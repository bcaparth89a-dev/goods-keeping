import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { requirePermission } from "../middleware/auth.middleware.js";
import { sendError, sendSuccess } from "../utils/response.js";
import { analyticsDatasets, analyticsSource, type Dataset } from "../services/analytics-source.js";
import { indiaDay } from "../services/finance.service.js";

const sql = Prisma.sql;
const empty = Prisma.empty;
const groups = {
  day: ["DATE_FORMAT(day,'%Y-%m-%d')", "DATE_FORMAT(day,'%Y-%m-%d')"],
  hour: ["LPAD(hour,2,'0')", "CONCAT(LPAD(hour,2,'0'),':00')"],
  week: ["DATE_FORMAT(DATE_SUB(day,INTERVAL WEEKDAY(day) DAY),'%Y-%m-%d')", "DATE_FORMAT(DATE_SUB(day,INTERVAL WEEKDAY(day) DAY),'%Y-%m-%d')"],
  month: ["DATE_FORMAT(day,'%Y-%m')", "DATE_FORMAT(day,'%Y-%m')"],
  year: ["YEAR(day)", "YEAR(day)"],
  party: ["COALESCE(partyId,party,'—')", "COALESCE(party,'—')"],
  goods: ["COALESCE(goodsId,goods,'—')", "COALESCE(goods,'—')"],
  actor: ["COALESCE(actorId,actor,'—')", "COALESCE(actor,'—')"],
  category: ["COALESCE(category,'—')", "COALESCE(category,'—')"],
  mode: ["COALESCE(mode,'—')", "COALESCE(mode,'—')"],
  document: ["COALESCE(entityId,id)", "COALESCE(document,'—')"],
  detail: ["COALESCE(detail,'—')", "COALESCE(detail,'—')"],
  reference: ["COALESCE(reference,'—')", "COALESCE(reference,'—')"],
} as const;
const dimensions = z.enum(["day","hour","week","month","year","party","goods","actor","category","mode","document","detail","reference"]);
const metrics = z.enum(["amount","quantity","weight","discount","cost","count","documents","parties","average","profit","grossProfit","quantityRate","weightRate","balance"]);
const metricSql: Record<z.infer<typeof metrics>, string> = {
  amount:"SUM(amount)", quantity:"SUM(quantity)", weight:"SUM(weight)", discount:"SUM(discount)",
  cost:"IF(SUM(entityType='sales' AND cost IS NULL)>0,NULL,SUM(cost))", count:"COUNT(*)",
  documents:"COUNT(DISTINCT entityId)", parties:"COUNT(DISTINCT partyId)",
  average:"SUM(amount)/NULLIF(COUNT(DISTINCT entityId),0)",
  profit:"IF(SUM(entityType='sales' AND cost IS NULL)>0,NULL,SUM(amount-COALESCE(cost,0)))",
  grossProfit:"IF(SUM(entityType='sales' AND cost IS NULL)>0,NULL,SUM(IF(category='Sales',amount-cost,NULL)))",
  quantityRate:"SUM(IF(unit='Q',rate*quantity,0))/NULLIF(SUM(IF(unit='Q',quantity,0)),0)",
  weightRate:"SUM(IF(unit='W',rate*weight,0))/NULLIF(SUM(IF(unit='W',weight,0)),0)",
  balance:"COALESCE(SUM(amount),0)",
};
const term = z.string().trim().min(1).max(160).optional();
const filters = z.object({
  dataset:z.enum(analyticsDatasets), from:z.string().date(), to:z.string().date(),
  party:term, goods:term, actor:term, document:term, mode:term, category:term,
  dimension:dimensions.default("day"), metric:metrics.default("amount"),
  drill:z.string().max(255).optional(), order:z.enum(["highest","lowest","chronological"]).default("chronological"),
  page:z.coerce.number().int().min(1).max(10000).default(1),
  limit:z.coerce.number().int().min(1).max(25).default(25),
  records:z.enum(["true","export"]).optional(),
  breakdown:z.string().max(300).optional(),
});
type Filter = z.infer<typeof filters>;
type Access = { role: string; permissions: Set<string>; tabs: string[] };
const access: Record<Dataset, [string, string][]> = {
  sales:[["sales:view","sales"]], saleStatus:[["sales:view","sales"]],
  repeatSales:[["sales:view","sales"],["contacts:view","contacts"]],
  purchases:[["purchases:view","purchases"]], purchaseStatus:[["purchases:view","purchases"]],
  customers:[["contacts:view","contacts"],["sales:view","sales"]],
  suppliers:[["contacts:view","contacts"],["purchases:view","purchases"]],
  stock:[["inventory:view","inventory"]], wastage:[["inventory:view","balance-items"]],
  catalog:[["inventory:view","inventory"]],
  stockMovement:[["inventory:view","goods-flow"],["sales:view","sales"],["purchases:view","purchases"]],
  china:[["sales:view","carates"]], marka:[["sales:view","carates"]],
  received:[["accounting:view","aavak-report"]], paid:[["accounting:view","javak-report"]],
  expenses:[["accounting:view","javak-report"]],
  cash:[["accounting:view","reports"]], bank:[["accounting:view","reports"]],
  profit:[["sales:view","sales"],["accounting:view","reports"],["inventory:view","inventory"]],
  discounts:[["sales:view","sales"],["accounting:view","reports"]],
  receivables:[["sales:view","sales"],["accounting:view","aavak-report"]],
  payables:[["purchases:view","purchases"],["accounting:view","javak-report"]],
  activity:[],
};
function allowed(actor: Access, dataset: Dataset) {
  return actor.role==="OWNER" || (dataset!=="activity" &&
    access[dataset].every(([permission,tab])=>actor.permissions.has(permission)&&actor.tabs.includes(tab)));
}
function clean(data: unknown) {
  return JSON.parse(JSON.stringify(data, (_, value) => typeof value==="bigint"?Number(value):value));
}
function where(filter: Filter) {
  return sql`TRUE
    ${filter.party?sql`AND LOCATE(${filter.party},party)>0`:empty}
    ${filter.goods?sql`AND LOCATE(${filter.goods},goods)>0`:empty}
    ${filter.actor?sql`AND LOCATE(${filter.actor},actor)>0`:empty}
    ${filter.document?sql`AND LOCATE(${filter.document},document)>0`:empty}
    ${filter.category?sql`AND LOCATE(${filter.category},category)>0`:empty}
    ${filter.mode?sql`AND mode=${filter.mode}`:empty}`;
}
function datedContacts(filter: Filter) {
  return (filter.dataset==="customers"||filter.dataset==="suppliers")&&["day","week","month","year"].includes(filter.dimension)
    ? sql`AND day BETWEEN ${filter.from} AND ${filter.to}` : empty;
}
function chart(dataset: Prisma.Sql, filter: Filter) {
  const [key,label]=groups[filter.dimension].map(value=>Prisma.raw(value));
  const time=["day","hour","week","month","year"].includes(filter.dimension);
  const calculation=Prisma.raw(metricSql[filter.metric]);
  return prisma.$queryRaw`SELECT CAST(${key} AS CHAR) groupKey, CAST(MAX(${label}) AS CHAR) label, ${calculation} value
    FROM (${dataset}) rows_data WHERE ${where(filter)} ${datedContacts(filter)} AND ${key} IS NOT NULL GROUP BY 1
    ORDER BY ${time&&filter.order==="chronological"?sql`groupKey ASC`:filter.order==="lowest"?sql`value IS NULL, value ASC, groupKey ASC`:sql`value IS NULL, value DESC, groupKey ASC`}
    LIMIT ${time&&filter.order==="chronological"?740:12}`;
}

export async function analyticsRoutes(app: FastifyInstance) {
  const preHandler=requirePermission("dashboard:view");
  app.get("/analytics/access",{preHandler},async(request,reply)=>
    sendSuccess(reply,analyticsDatasets.filter(dataset=>allowed(request.userSession!,dataset))));
  app.get("/analytics",{preHandler},async(request,reply)=>{
    const parsed=filters.safeParse(request.query);
    if(!parsed.success)return sendError(reply,"Check analytics filters.",400);
    const f=parsed.data;
    if(!allowed(request.userSession!,f.dataset))return sendError(reply,"Analytics access denied.",403);
    const days=(Date.parse(f.to)-Date.parse(f.from))/86400000;
    if(days<0||days>731||f.to>indiaDay())return sendError(reply,"Choose up to two years ending on or before today.",400);
    const business=request.userSession!.businessId!;
    const dataset=analyticsSource(f.dataset,{business,from:f.from,to:f.to,hideSalesCost:!allowed(request.userSession!,"stock")});
    const qualified=where(f);
    const stockBalance=f.dataset==="cash"||f.dataset==="bank";
    const history=stockBalance?analyticsSource(f.dataset,{business,from:"1000-01-01",to:f.to}):null;
    if(f.records){
      const bucket=Prisma.raw(groups[f.dimension][0]);
      if(f.metric==="balance"&&(!history||f.dimension!=="day"||
        (f.drill!==undefined&&(!z.string().date().safeParse(f.drill).success||f.drill<f.from||f.drill>f.to)))) {
        return sendError(reply,"Choose a valid account balance date.",400);
      }
      const detailSource=f.metric==="balance"&&history?history:dataset;
      const selected=f.drill===undefined?qualified:f.metric==="balance"
        ?sql`${qualified} AND day<=${f.drill}`:sql`${qualified} ${datedContacts(f)} AND CAST(${bucket} AS CHAR)=${f.drill}`;
      const limit=f.records==="export"?5000:f.limit;
      const offset=f.records==="export"?0:(f.page-1)*limit;
      const [rows,[total]]=await prisma.$transaction([
        prisma.$queryRaw`SELECT * FROM (${detailSource}) rows_data WHERE ${selected} ORDER BY day DESC,id LIMIT ${limit} OFFSET ${offset}`,
        prisma.$queryRaw<{count:bigint;value:Prisma.Decimal|null}[]>`SELECT COUNT(*) count,
          ${Prisma.raw(metricSql[f.metric])} value FROM (${detailSource}) rows_data WHERE ${selected}`,
      ]);
      if(f.records==="export"&&Number(total.count)>limit)return sendError(reply,"Narrow the filters to export up to 5,000 records.",422);
      return sendSuccess(reply,clean({rows,total,pageSize:limit}));
    }
    const specs=(f.breakdown??"").split(",").filter(Boolean).map(spec=>{
      const [dimension, metric, order]=spec.split(":");
      return z.object({dimension:dimensions,metric:metrics,order:z.enum(["highest","lowest","chronological"]).default("chronological")}).safeParse({dimension,metric,order});
    });
    if(specs.length>6||specs.some(s=>!s.success||(s.data.metric==="balance"&&(!history||s.data.dimension!=="day")))) {
      return sendError(reply,"Invalid chart breakdown.",400);
    }
    const [summary, charts, balance] = await Promise.all([
      prisma.$queryRaw`SELECT COUNT(*) records, COUNT(DISTINCT entityId) documents,
        COUNT(DISTINCT partyId) parties, COUNT(DISTINCT goodsId) goods, COALESCE(SUM(amount),0) amount,
        COALESCE(SUM(quantity),0) quantity, COALESCE(SUM(weight),0) weight, COALESCE(SUM(discount),0) discount,
        SUM(cost) cost, SUM(IF(entityType='sales' AND cost IS NULL,1,0)) missingCost,
        SUM(IF(category='Sales',amount,0)) revenue,
        SUM(IF(category='Operating expenses',-amount,0)) expenses,
        SUM(IF(category='Other recorded income',amount,0)) otherIncome,
        SUM(IF(category='Settlement discounts',-amount,0)) settlementDiscounts,
        COUNT(DISTINCT CASE WHEN category='Active in period' THEN partyId END) activeParties,
        SUM(amount>0) positiveCount, SUM(IF(amount>0,amount,0)) inflow, SUM(IF(amount<0,-amount,0)) outflow
        FROM (${dataset}) rows_data WHERE ${qualified}`,
      Promise.all(specs.flatMap(spec=>spec.success?[spec.data.metric==="balance"&&history
        ? prisma.$queryRaw`WITH RECURSIVE days AS (
          SELECT CAST(${f.from} AS DATE) day
          UNION ALL SELECT DATE_ADD(day,INTERVAL 1 DAY) FROM days WHERE day<${f.to}
        ), daily AS (
          SELECT day,SUM(amount) movement FROM (${history}) rows_data WHERE ${qualified}
          GROUP BY day
        ), opening AS (
          SELECT COALESCE(SUM(movement),0) amount FROM daily WHERE day<${f.from}
        ) SELECT DATE_FORMAT(days.day,'%Y-%m-%d') groupKey, DATE_FORMAT(days.day,'%Y-%m-%d') label,
          opening.amount+SUM(COALESCE(daily.movement,0)) OVER (ORDER BY days.day) value
          FROM days LEFT JOIN daily ON daily.day=days.day CROSS JOIN opening ORDER BY days.day`
        :chart(dataset,{...f,...spec.data})]:[])),
      history?prisma.$queryRaw`SELECT COALESCE(SUM(IF(day<${f.from},amount,0)),0) opening,
          COALESCE(SUM(amount),0) closing
        FROM (${history}) rows_data WHERE ${qualified}`:[],
    ]);
    return sendSuccess(reply,clean({summary:(summary as unknown[])[0],charts,balance:(balance as unknown[])[0]??null}));
  });
}
