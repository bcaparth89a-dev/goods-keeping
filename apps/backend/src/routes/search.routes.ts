import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { apiTabs } from "../config/business-tabs.js";
import { prisma } from "../config/database.js";
import { requireBusinessUser, requirePlatformAdmin } from "../middleware/auth.middleware.js";
import { sendError, sendSuccess } from "../utils/response.js";

const input = z.object({
  q: z.string().trim().min(1).max(120),
  scope: z.enum(["all","goods","contacts","supplier","customer","purchases","sales","inventory","ledger","lot","activities","business","users","finance","aavak","javak"]).default("all"),
  business: z.string().uuid().optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
});
type Input = z.infer<typeof input>;
type Result = { id: string; kind: string; name: string; detail?: string | null; date?: Date; businessId?: string | null };
type Has = (permission: string) => boolean;

function tenantSearch(f: Input, businessId: string, has: Has, visible:(kind:string)=>boolean=()=>true): Promise<Result[]> {
  const search = { contains: f.q };
  const forScope = (...scopes: Input["scope"][]) => f.scope === "all" || scopes.includes(f.scope);
  const isRange = !!(f.from || f.to);
  const dateRange = isRange ? {
    gte: f.from ? new Date(f.from + "T00:00:00Z") : undefined,
    lte: f.to ? new Date(f.to + "T00:00:00Z") : undefined,
  } : undefined;
  const serial = f.q.replace(/^#/, "");
  const serialNumber = /^\d{1,9}$/.test(serial) ? Number(serial) : undefined;
  const tasks: Array<Promise<Result[]>> = [];
  if (visible("goods") && !isRange && forScope("goods", "inventory", "purchases", "sales", "ledger") && has("inventory:view")) tasks.push(prisma.good.findMany({
    where: { businessId, archivedAt: null, name: search },
    orderBy: [{ name: "asc" }, { id: "asc" }], take: 5, select: { id: true, name: true },
  }).then(rows => rows.map(row => ({ ...row, kind: "goods" }))));
  if (visible("contacts") && !isRange && forScope("contacts", "supplier", "customer", "purchases", "sales", "inventory", "ledger") && has("contacts:view")) {
    const type = ["supplier","purchases","inventory"].includes(f.scope) ? { in: ["SUPPLIER", "BOTH"] as const }
      : ["customer","sales"].includes(f.scope) ? { in: ["CUSTOMER", "BOTH"] as const } : undefined;
    tasks.push(prisma.contact.findMany({
      where: { businessId, archivedAt: null, type: type ? { in: [...type.in] } : undefined,
        OR: [{ name: search }, { mobile: search }] },
      orderBy: [{ name: "asc" }, { id: "asc" }], take: 5, select: { id: true, name: true, type: true },
    }).then(rows => rows.map(({ type, ...row }) => ({ ...row, kind: type ?? "contacts" }))));
  }
  const where = { businessId, invoiceDate: dateRange, OR: isRange ? undefined : [
    ...(serialNumber !== undefined ? [{ serialNumber }] : []),
    { invoiceNumber: search },
    { lines: { some: { OR: [{ customerName: search }, { itemName: search }] } } },
  ] };
  const select = { id: true, invoiceDate: true, serialNumber: true, invoiceNumber: true, status: true } as const;
  if (visible("purchase") && forScope("purchases", "ledger") && has("purchases:view")) tasks.push(prisma.purchaseInvoice.findMany({
    where, select, orderBy: [{ invoiceDate: "desc" }, { id: "desc" }], take: 5,
  }).then(rows => rows.map(row => ({ id: row.id, name: row.invoiceNumber ?? "#" + row.serialNumber, date: row.invoiceDate, kind: "purchase", detail: row.status }))));
  if (visible("sale") && forScope("sales", "ledger") && has("sales:view")) tasks.push(prisma.salesInvoice.findMany({
    where, select, orderBy: [{ invoiceDate: "desc" }, { id: "desc" }], take: 5,
  }).then(rows => rows.map(row => ({ id: row.id, name: row.invoiceNumber ?? "#" + row.serialNumber, date: row.invoiceDate, kind: "sale", detail: row.status }))));
  if (visible("waste") && forScope("inventory", "ledger") && has("inventory:view")) tasks.push(prisma.balanceItem.findMany({
    where: { businessId, recordedDate: dateRange, OR: isRange ? undefined : [
      ...(serialNumber !== undefined ? [{ serialNumber }] : []), { reason: search },
      { purchaseLine: { OR: [{ itemName: search }, { customerName: search }] } },
    ] },
    select: { id: true, serialNumber: true, recordedDate: true, purchaseLine: { select: { itemName: true } } },
    orderBy: [{ recordedDate: "desc" }, { id: "desc" }], take: 5,
  }).then(rows => rows.map(row => ({ id: row.id, kind: "waste", name: "#" + row.serialNumber + " · " + row.purchaseLine.itemName, date: row.recordedDate }))));
  if (visible("lot") && (f.scope === "lot" || !isRange && f.scope === "all" && /^[a-f0-9-]{6,36}$/i.test(f.q)) && has("inventory:view")) {
    tasks.push(prisma.inventoryLot.findMany({
      where: { businessId, id: { startsWith: f.q } }, take: 5, orderBy: { id: "asc" },
      select: { id: true, purchaseDate: true, purchaseLine: { select: { itemName: true } } },
    }).then(rows => rows.map(row => ({ id: row.id, kind: "lot", name: row.id, detail: row.purchaseLine.itemName, date: row.purchaseDate }))));
  }
  return Promise.all(tasks).then(rows => rows.flat());
}

export async function searchRoutes(app: FastifyInstance) {
  app.get("/search/suggestions", { preHandler: requireBusinessUser }, async (request, reply) => {
    const query = input.safeParse(request.query);
    if (!query.success) return sendError(reply, "Invalid search.", 400);
    const f = query.data;
    if (f.from && f.to && f.from > f.to) return sendError(reply, "Invalid date range.", 400);
    const session = request.userSession!;
    const has = (code: string) => session.role === "OWNER" || session.permissions.has(code);
    if (f.scope === "activities") {
      if (session.role!=="OWNER") return sendSuccess(reply, []);
      const rows = await prisma.auditLog.findMany({
        where: { businessId: session.businessId!,
          OR: [{ actorName: { contains: f.q } }, { action: { contains: f.q } }] },
        select: { id: true, actorName: true, action: true }, orderBy: { createdAt: "desc" }, take: 8,
      });
      return sendSuccess(reply, rows.map(row => ({ id: row.id, kind: "activities", name: row.actorName, detail: row.action })));
    }
    const financial=["finance","aavak","javak","all"].includes(f.scope)&&has("accounting:view")&&!f.from&&!f.to;
    const financeDirections=(["IN","OUT"] as const).filter(direction=>
      (f.scope!=="aavak"||direction==="IN")&&(f.scope!=="javak"||direction==="OUT")&&
      (!/^R-/i.test(f.q)||direction==="IN")&&(!/^P-/i.test(f.q)||direction==="OUT")&&
      (session.role==="OWNER"||session.tabs.includes("reports")||session.tabs.includes(direction==="IN"?"aavak-report":"javak-report")));
    const matchingNumber=/^(?:[RP]-)?(\d{1,9})$/i.exec(f.q)?.[1];
    const finance=financial&&financeDirections.length?await prisma.financeVoucher.findMany({
      where:{businessId:session.businessId!,cancelledAt:null,direction:{in:financeDirections},
        OR:[...(matchingNumber?[{number:Number(matchingNumber)}]:[]),{reference:{contains:f.q}},
          {lines:{some:{supersededAt:null,OR:[{partyName:{contains:f.q}},{particulars:{contains:f.q}}]}}}]},
      orderBy:[{postedOn:"desc"},{id:"desc"}],take:8,select:{id:true,direction:true,number:true,postedOn:true,reference:true},
    }):[];
    const financeHits=finance.map(row=>({id:row.id,kind:row.direction==="IN"?"receipt":"payment",name:(row.direction==="IN"?"R-":"P-")+String(row.number).padStart(3,"0"),date:row.postedOn,detail:row.reference}));
    reply.header("Cache-Control", "no-store");
    const tabPaths:Record<string,string>={purchase:"/purchases",sale:"/sales",waste:"/balance-items",lot:"/inventory/flow"};
    const visible=(kind:string)=>session.role==="OWNER" || (kind==="goods"
      ? session.tabs.some(tab=>["goods","inventory","goods-ledger","goods-flow","purchases","sales","party-ledger","balance-items"].includes(tab))
      : kind==="contacts"
      ? session.tabs.some(tab=>["contacts","party-ledger","purchases","sales","goods-flow","goods-ledger","aavak","javak"].includes(tab))
      : (apiTabs(tabPaths[kind]??"","GET",undefined,undefined)??[]).some(tab=>session.tabs.includes(tab)));
    return sendSuccess(reply, [...await tenantSearch(f, session.businessId!, has,visible),...financeHits]);
  });

  app.get("/admin/search/suggestions", { preHandler: requirePlatformAdmin }, async (request, reply) => {
    const query = input.safeParse(request.query);
    if (!query.success) return sendError(reply, "Invalid search.", 400);
    const f = query.data;
    if (f.from && f.to && f.from > f.to) return sendError(reply, "Invalid date range.", 400);
    reply.header("Cache-Control", "no-store");
    if (f.business && f.scope === "all") {
      const business = await prisma.business.findFirst({ where: { id: f.business, isDeleted: false }, select: { id: true } });
      if (!business) return sendError(reply, "Business not found.", 404);
      return sendSuccess(reply, await tenantSearch(f, business.id, () => true));
    }
    const text = { contains: f.q };
    const tasks: Array<Promise<Result[]>> = [];
    if (f.scope === "all" || f.scope === "business") tasks.push(prisma.business.findMany({
      where: { isDeleted: false, OR: [{ name: text }, { code: text }, { email: text }, { phone: text }] },
      select: { id: true, name: true, code: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 8,
    }).then(rows => rows.map(row => ({ id: row.id, name: row.name, detail: row.code, kind: "business" }))));
    if (f.scope === "all" || f.scope === "users") tasks.push(prisma.user.findMany({
      where: { isDeleted: false, OR: [{ name: text }, { loginId: text }, { email: text }, { business: { name: text } }] },
      select: { id: true, name: true, loginId: true, businessId: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 8,
    }).then(rows => rows.map(row => ({ id: row.id, name: row.name, detail: row.loginId, businessId: row.businessId, kind: "users" }))));
    if (f.scope === "activities") tasks.push(prisma.auditLog.findMany({
      where: { OR: [{ actorName: text }, { action: text }] }, select: { id: true, actorName: true, action: true },
      orderBy: { createdAt: "desc" }, take: 8,
    }).then(rows => rows.map(row => ({ id: row.id, name: row.actorName, detail: row.action, kind: "activities" }))));
    return sendSuccess(reply, (await Promise.all(tasks)).flat());
  });
}

