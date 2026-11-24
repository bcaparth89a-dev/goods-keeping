import type { FastifyInstance } from "fastify";
import { auditMutation } from "../services/activity.service.js";
import { Prisma, type MasterKind } from "@prisma/client";
import { z } from "zod";
import { sellableStock, stockAvailable } from "../services/inventory.service.js";
import { lockMasterBusiness } from "../services/master-lock.js";
import { prisma } from "../config/database.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { ConflictError, NotFoundError } from "../utils/errors.js";
import { sendError, sendSuccess } from "../utils/response.js";

const stateCodes = [
  "AN", "AP", "AR", "AS", "BR", "CH", "CG", "DH", "DL", "GA", "GJ", "HR",
  "HP", "JK", "JH", "KA", "KL", "LA", "LD", "MP", "MH", "MN", "ML", "MZ",
  "NL", "OD", "PY", "PB", "RJ", "SK", "TN", "TS", "TR", "UP", "UK", "WB",
] as const;
const name = z.string().trim().min(1).max(160);
const optionalText = z.string().trim().max(2000).nullish();
export const goodSchema = z.object({
  name,
  unit: z.enum(["CRATE", "BOX", ""]).nullish(),
  note: optionalText,
}).transform((input) => ({ ...input, kind: "goods" as const }));
export const contactSchema = z.object({
  name,
  type: z.enum(["CUSTOMER", "SUPPLIER", "BOTH", "WORKER", "OTHER", ""]).nullish(),
  otherType: z.string().trim().max(80).nullish(),
  note: optionalText,
  address: optionalText,
  state: z.union([z.enum(stateCodes), z.literal("")]).nullish(),
  mobile: z.string().transform((value) => value.trim().replace(/[\s()-]/g, "").replace(/^\+91(?=\d{10}$)/, ""))
    .refine((value) => !value || /^[6-9]\d{9}$/.test(value), { message: "INVALID_MOBILE" }).nullish(),
}).refine(input => input.type !== "OTHER" || Boolean(input.otherType), { path: ["otherType"], message: "Enter the other contact type" })
  .transform(input => ({ ...input, kind: "contacts" as const, otherType: input.type === "OTHER" ? input.otherType : null }));

const listQuery = z.object({
  search: z.string().trim().max(160).optional(),
  type: z.enum(["CUSTOMER", "SUPPLIER", "BOTH", "UNCLASSIFIED"]).optional(),
});
const recordId = z.string().uuid();
const lookupQuery = listQuery.pick({ search: true }).extend({ kind: z.enum(["goods", "contacts"]).optional() });

export async function nextSerial(tx: Prisma.TransactionClient, businessId: string, kind: MasterKind) {
  const counter = await tx.masterSerial.upsert({
    where: { businessId_kind: { businessId, kind } },
    create: { businessId, kind, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
    select: { lastNumber: true },
  });
  return counter.lastNumber;
}

export async function masterRoutes(app: FastifyInstance) {
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2021", "P2022"].includes(error.code)) {
      return sendError(reply, "Master data database update is required.", 503, "MASTER_SCHEMA_REQUIRED");
    }
    throw error;
  });
  for (const kind of ["goods", "contacts"] as const) {
    const isGoods = kind === "goods";
    const permission = isGoods ? "inventory" : "contacts";
    const url = "/" + kind;

    app.get(url, { preHandler: requirePermission(permission + ":view") }, async (request, reply) => {
      const where = { businessId: request.userSession!.businessId!, archivedAt: null };
      const orderBy = { serialNumber: "asc" } as const;
      const query = listQuery.safeParse(request.query);
      if (!query.success || (isGoods && query.data.type)) return sendError(reply, "Invalid list filters", 400, "INVALID_MASTER");
      const { search, type } = query.data;
      const contactTypes = type === "CUSTOMER" || type === "SUPPLIER" ? [type, "BOTH"] as const : type === "BOTH" ? ["BOTH"] as const : undefined;
      const data = isGoods
        ? await prisma.good.findMany({ where: { ...where, name: search ? { contains: search } : undefined }, orderBy })
        : await prisma.contact.findMany({
          where: {
            ...where,
            type: type === "UNCLASSIFIED" ? null : contactTypes ? { in: [...contactTypes] } : undefined,
            OR: search ? [{ name: { contains: search } }, { mobile: { contains: search } }] : undefined,
          },
          orderBy,
        });
      return sendSuccess(reply, data);
    });

    app.get<{ Params: { id: string } }>(url + "/:id", { preHandler: requirePermission(permission + ":view") }, async (request, reply) => {
      const id = recordId.safeParse(request.params.id);
      if (!id.success) return sendError(reply, "Invalid record ID", 400, "INVALID_MASTER");
      const where = { id: id.data, businessId: request.userSession!.businessId!, archivedAt: null };
      const data = isGoods ? await prisma.good.findUnique({ where }) : await prisma.contact.findUnique({ where });
      if (!data) throw new NotFoundError("Record");
      return sendSuccess(reply, data);
    });

    const save = (editing: boolean) => {
      app.route<{ Params: { id?: string } }>({
        method: editing ? "PATCH" : "POST",
        url: editing ? url + "/:id" : url,
        preHandler: requirePermission(permission + (editing ? ":edit" : ":create")),
        async handler(request, reply) {
          const businessId = request.userSession!.businessId!;
          const id = request.params?.id;
          if (editing && !recordId.safeParse(id).success) return sendError(reply, "Invalid record ID", 400, "INVALID_MASTER");
          const parsed = (isGoods ? goodSchema : contactSchema).safeParse(request.body);
          if (!parsed.success) {
            const mobile = parsed.error.issues.some((issue) => issue.path[0] === "mobile");
            return sendError(reply, "Invalid master record", 400, mobile ? "INVALID_MOBILE" : "INVALID_MASTER");
          }
          const input = parsed.data;
          const nameKey = input.name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
          if (!nameKey || nameKey.length > 191) return sendError(reply, "Invalid name", 400, "INVALID_MASTER");
          const common = { name: input.name, nameKey };
          try {
            const data = await prisma.$transaction(async (tx) => {
              await lockMasterBusiness(tx, businessId);
              const action=editing?"MASTER_UPDATED":"MASTER_CREATED";
              if (input.kind === "goods") {
                const values = { ...common, unit: input.unit || null, note: input.note || null };
                const before=id?await tx.good.findFirst({where:{id,businessId,archivedAt:null}}):null;
                const after=id?await tx.good.update({where:{id,businessId,archivedAt:null},data:values}):
                  await tx.good.create({data:{...values,businessId,serialNumber:await nextSerial(tx,businessId,"GOODS")}});
                await auditMutation(tx,request,"inventory",action,"goods",after.id,{serialNumber:after.serialNumber,before,after});
                return after;
              }
              const mobile = input.mobile || null;
              const collision = await tx.contact.findFirst({
                where: { businessId, nameKey, id: id ? { not: id } : undefined, mobile: mobile ? null : undefined },
                select: { id: true },
              });
              if (collision) throw new ConflictError("A contact with this name already exists. Edit the existing record or distinguish both contacts by mobile number.");
              const values = { ...common, address: input.address || null, state: input.state || null, mobile, type: input.type || null, otherType: input.otherType ?? null, note: input.note || null };
              const before=id?await tx.contact.findFirst({where:{id,businessId,archivedAt:null}}):null;
              const after=id?await tx.contact.update({where:{id,businessId,archivedAt:null},data:values}):
                await tx.contact.create({data:{...values,businessId,serialNumber:await nextSerial(tx,businessId,"CONTACTS")}});
              await auditMutation(tx,request,"contacts",action,"contact",after.id,{serialNumber:after.serialNumber,before,after});
              return after;
            });
            return sendSuccess(reply, data, undefined, editing ? 200 : 201);
          } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError) {
              if (error.code === "P2002") throw new ConflictError("A record with this name or mobile number already exists.");
              if (error.code === "P2025") throw new NotFoundError("Record");
            }
            throw error;
          }
        },
      });
    };
    save(false);
    save(true);

    app.delete<{ Params: { id: string } }>(url + "/:id", { preHandler: requirePermission(permission + ":delete") }, async (request, reply) => {
      const businessId = request.userSession!.businessId!;
      const id = recordId.safeParse(request.params.id);
      if (!id.success) return sendError(reply, "Invalid record ID", 400, "INVALID_MASTER");
      const where = { id: id.data, businessId, archivedAt: null };
      const data = { archivedAt: new Date() };
      const result = await prisma.$transaction(async (tx) => {
        await lockMasterBusiness(tx, businessId);
        if (isGoods && await tx.inventoryLot.count({ where: { businessId, goodId: id.data, ...stockAvailable } })) {
          throw new ConflictError("Goods with available stock cannot be archived.");
        }
        const result=await (isGoods ? tx.good.updateMany({ where, data }) : tx.contact.updateMany({ where, data }));
        if(result.count)await auditMutation(tx,request,isGoods?"inventory":"contacts","MASTER_ARCHIVED",isGoods?"goods":"contact",id.data,
          {before:{archived:false},after:{archived:true}});
        return result;
      });
      if (!result.count) throw new NotFoundError("Record");
      return sendSuccess(reply);
    });
  }

  for (const module of ["purchases", "sales"] as const) {
    app.get("/" + module + "/master-options", { preHandler: requirePermission(module + ":create") }, async (request, reply) => {
      const where = { businessId: request.userSession!.businessId!, archivedAt: null };
      const parsed = lookupQuery.safeParse(request.query);
      if (!parsed.success) return sendError(reply, "Invalid lookup filters", 400, "INVALID_MASTER");
      const { search, kind } = parsed.data;
      const orderBy = [{ name: "asc" }, { serialNumber: "asc" }] as const;
      const name = search ? { contains: search } : undefined;
      const phone = search?.replace(/[\s()+-]/g, "");
      const take = kind && !search ? 60 : undefined;
      const [goods, contacts] = await Promise.all([
        kind === "contacts" ? [] : prisma.good.findMany({
          where: { ...where, name, ...(module === "sales" ? { inventoryLots: { some: { businessId: where.businessId, ...sellableStock } } } : {}) }, orderBy: [...orderBy], take,
          select: { id: true, name: true, unit: true, serialNumber: true, note: true,
            inventoryLots: {
              where: { businessId: where.businessId, ...sellableStock, id: module === "sales" ? undefined : { in: [] } },
              select: { id: true, remainingQuantity: true, remainingWeight: true, purchaseLine: { select: { customerName: true, goodsUnit: true } } },
              orderBy: [{ purchaseDate: "asc" }, { id: "asc" }],
            },
          },
        }),
        kind === "goods" ? [] : prisma.contact.findMany({
          where: {
            ...where, type: { in: ["BOTH", module === "sales" ? "CUSTOMER" : "SUPPLIER"] },
            OR: search ? [{ name }, ...(phone && /^\d+$/.test(phone) ? [{ mobile: { contains: phone.length === 12 && phone.startsWith("91") ? phone.slice(2) : phone } }] : [])] : undefined,
          },
          orderBy: [...orderBy], take,
          select: { id: true, name: true, mobile: true, serialNumber: true, type: true, state: true, address: true },
        }),
      ]);
      return sendSuccess(reply, {
        goods: goods.map(({ inventoryLots, ...good }) => {
          if (!inventoryLots || !inventoryLots.length) return good;
          const quantities = new Map<string, number>();
          for (const lot of inventoryLots) {
            const unit = lot.purchaseLine.goodsUnit ?? "stockUnitsUnspecified";
            quantities.set(unit, (quantities.get(unit) ?? 0) + Math.round(Number(lot.remainingQuantity) * 100));
          }
          return {
            ...good,
            stock: {
              quantities: [...quantities].map(([unit, quantity]) => ({ unit, quantity: quantity / 100 })),
              weight: inventoryLots.reduce((sum, lot) => sum + Math.round(Number(lot.remainingWeight) * 100), 0) / 100,
              supplier: inventoryLots[0].purchaseLine.customerName,
              firstLot: inventoryLots[0].id.slice(0, 8), lotCount: inventoryLots.length,
            },
          };
        }),
        contacts,
      });
    });
  }
}
