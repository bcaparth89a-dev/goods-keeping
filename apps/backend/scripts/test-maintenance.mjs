import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import argon2 from "argon2";
import { Prisma } from "@prisma/client";
import { prisma } from "../dist/config/database.js";
import { authRoutes } from "../dist/routes/auth.routes.js";
import { maintenanceAdminRoutes,maintenanceBusinessRoutes,reminderDay } from "../dist/routes/maintenance.routes.js";
import { indiaDay } from "../dist/services/finance.service.js";
import { AppError } from "../dist/utils/errors.js";

const database=new URL(process.env.DATABASE_URL);
assert(["localhost","127.0.0.1"].includes(database.hostname),"Maintenance tests require a local MySQL database.");
const app=Fastify();
app.setErrorHandler((error,_request,reply)=>{
  if(error instanceof AppError)return reply.code(error.statusCode).send({error:error.message});
  throw error;
});
await app.register(cookie);
await app.register(authRoutes);
await app.register(maintenanceAdminRoutes);
await app.register(maintenanceBusinessRoutes);

const prefix="maintenance-test-"+randomUUID();
const password=randomUUID()+"#Testing";
const hash=await argon2.hash(password);
const fixtureBusinesses=[];
const accounts=[];
const dayMs=86400000;
const today=indiaDay();
const relative=days=>new Date(Date.parse(today)+days*dayMs).toISOString().slice(0,10);
const business=async (name,options={})=>{
  const created=await prisma.business.create({data:{code:prefix.slice(-18)+name,name:prefix+" "+name,...options}});
  fixtureBusinesses.push(created);
  return created;
};
async function newUser(role,key,businessId,isActive=true){
  const user=await prisma.user.create({data:{businessId,loginId:prefix+"-"+key,name:key,passwordHash:hash,isActive,
    userRoles:{create:{role:{connect:{name:role}}}}}});
  accounts.push(user);
  return user;
}
async function login(user,portal="business"){
  const response=await app.inject({method:"POST",url:"/auth/login",payload:{loginId:user.loginId,password,portal}});
  assert.equal(response.statusCode,200,response.payload);
  return {cookie:response.cookies.map(cookie=>cookie.name+"="+cookie.value).join("; "),"x-portal":portal};
}
async function request(headers,url,options={},expected=200){
  const response=await app.inject({url,headers,...options});
  assert.equal(response.statusCode,expected,response.payload.slice(0,900));
  if(response.headers["content-type"]?.includes("json"))return response.json().data;
  return response.rawPayload;
}

try{
  for(let day=0;day<7;day++)assert.equal(reminderDay("2028-02-28",new Date(Date.parse("2028-02-28")+day*dayMs).toISOString().slice(0,10)),day<5?day+1:0);
  assert.equal(reminderDay("2028-02-28","2028-02-27"),0);

  const original=new Date(relative(-360)+"T18:29:59Z"); // Still the previous calendar day in India.
  const nearBoundary=new Date(relative(-360)+"T18:30:00Z");
  const first=await business("primary",{createdAt:original});
  const separate=await business("separate",{createdAt:nearBoundary});
  const inactive=await business("inactive",{isActive:false,status:"INACTIVE"});
  const adminUser=await newUser("PLATFORM_ADMIN","admin",null);
  const ownerUser=await newUser("OWNER","owner",first.id);
  const secondOwner=await newUser("OWNER","co-owner",first.id);
  const partnerUser=await newUser("ACCOUNTING_PARTNER","partner",first.id);
  const partnerTwo=await newUser("ACCOUNTING_PARTNER","second-partner",first.id);
  const otherUser=await newUser("OWNER","other-business-owner",separate.id);
  const inactiveUser=await newUser("ACCOUNTING_PARTNER","inactive-account",first.id,false);
  const admin=await login(adminUser,"admin");
  const owner=await login(ownerUser),partner=await login(partnerUser),other=await login(otherUser);
  const initialPath="/admin/maintenance?business="+first.id;
  await request({},"/admin/hierarchy",{},401);
  await request(owner,"/admin/hierarchy",{},403);
  await request(owner,initialPath,{},403);
  await request(admin,"/business/maintenance",{},403);
  assert.equal((await app.inject({method:"POST",url:"/auth/login",payload:{loginId:inactiveUser.loginId,password,portal:"business"}})).statusCode,403);
  await request(admin,"/admin/maintenance/rate",{method:"PUT",payload:{business:first.id,amount:"1250.75"}});
  const hierarchy=await request(admin,"/admin/hierarchy?q="+encodeURIComponent(prefix));
  assert.equal(hierarchy.total,3);
  assert.equal(hierarchy.businesses.find(b=>b.id===first.id).users.length,5);
  assert.equal(hierarchy.businesses.find(b=>b.id===inactive.id).status,"Inactive");
  assert.equal(hierarchy.businesses.find(b=>b.id===separate.id).users.filter(u=>u.category==="ACCOUNTING_PARTNER").length,0);
  assert.equal(hierarchy.businesses.find(b=>b.id===first.id).users.find(u=>u.id===ownerUser.id).lastLogin!==null,true);
  const filtered=await request(admin,"/admin/hierarchy?q=second-partner&role=ACCOUNTING_PARTNER");
  assert(filtered.businesses.find(b=>b.id===first.id)?.users.some(u=>u.id===partnerTwo.id));
  assert(!filtered.businesses.some(b=>b.id===separate.id));

  const list=async()=>request(admin,initialPath);
  const get=async()=>(await list()).rows[0];
  let cycle=await get();
  assert.equal(cycle.dueDate,today);
  assert.equal(cycle.businessCreatedAt,original.toISOString());
  assert.equal(cycle.amount,"1250.75");
  assert.equal((await request(other,"/business/maintenance")).cycles[0].dueDate,relative(1));
  const claim=headers=>request(headers,"/business/maintenance/reminder",{method:"POST",payload:{}});
  const claimed=await Promise.all([claim(owner),claim(owner)]);
  assert.equal(claimed.filter(result=>result.reminder?.day===1).length,1);
  assert.equal((await claim(partner)).reminder.day,1);
  assert.equal((await claim(await login(ownerUser))).reminder,null);
  assert.equal((await claim(other)).reminder,null);
  const acknowledge="/business/maintenance/"+cycle.id+"/acknowledge";
  await request(other,acknowledge,{method:"POST",payload:{date:today}},404);
  await request(owner,acknowledge,{method:"POST",payload:{date:today}});
  await request(owner,acknowledge,{method:"POST",payload:{date:today}});
  assert.equal((await get()).paid,0);

  const update=async (row,fields={},expected=200)=>request(admin,"/admin/maintenance/"+row.id,{method:"PUT",
    payload:{revision:row.updatedAt,dueDate:row.dueDate,provided:Boolean(row.provided),paid:Boolean(row.paid),notes:"Fixture audit",...fields}},expected);
  cycle=await update(await get(),{dueDate:relative(-4)});
  assert.equal((await claim(await login(secondOwner))).reminder.day,5);
  cycle=await update(await get(),{dueDate:relative(-5)});
  const secondPartner=await login(partnerTwo);
  assert.equal((await claim(secondPartner)).reminder,null);
  cycle=await update(await get(),{dueDate:today,provided:true});
  assert.equal(cycle.provided,1);
  assert.equal(cycle.paid,0);
  assert.equal((await claim(secondPartner)).reminder,null);
  await update(await get(),{paid:true},422);
  const stale=await get();
  await request(admin,"/admin/maintenance/rate",{method:"PUT",payload:{business:first.id,amount:"1500.00"}});
  assert.equal((await get()).amount,"1250.75");
  cycle=await update(await get(),{paid:true,paymentDate:today,paymentMethod:"Bank transfer",paymentReference:"FIXTURE"});
  assert.equal(cycle.paid,1);
  await update(stale,{},409);
  const history=await list();
  assert.equal(history.rows.length,2);
  const next=history.rows.find(r=>r.cycle===2);
  assert.equal(next.dueDate,relative(360));
  assert.equal(next.amount,"1500.00");
  const audited=await request(admin,"/admin/maintenance/"+cycle.id+"/history");
  assert(audited.audit.some(row=>row.action==="MAINTENANCE_PAYMENT_RECEIVED"));
  assert(audited.audit.some(row=>row.action==="MAINTENANCE_COMPLETED"));
  assert(audited.audit.some(row=>row.action==="MAINTENANCE_OVERDUE"));
  assert.equal(audited.reminders.length,3);
  assert.equal(audited.reminders.filter(row=>row.acknowledgedAt).length,1);
  assert.equal((await prisma.business.findUnique({where:{id:first.id}})).createdAt.toISOString(),original.toISOString());
  const otherCycle=(await request(admin,"/admin/maintenance?business="+separate.id)).rows[0];
  const paidOnly=await update(otherCycle,{dueDate:today,paid:true,amount:"250.00",paymentDate:today,paymentMethod:"Cash",paymentReference:"FIXTURE-OTHER"});
  assert.equal(paidOnly.provided,0);
  assert.equal((await claim(other)).reminder,null);
  assert.equal((await request(admin,"/admin/maintenance?business="+separate.id)).rows.length,1);
  const paid=await request(admin,initialPath+"&payment=paid");
  assert.equal(paid.summary.received,"1250.75");
  assert.equal(paid.rows.length,1);
  const xlsx=await request(admin,initialPath+"&format=xlsx");
  assert.equal(xlsx.subarray(0,2).toString(),"PK");
  if(process.env.GK_MAINTENANCE_PDF_OUTPUT){
    const pdf=await request(admin,initialPath+"&format=pdf");
    assert.equal(pdf.subarray(0,4).toString(),"%PDF");
    await writeFile(process.env.GK_MAINTENANCE_PDF_OUTPUT,pdf);
  }
  console.log("Maintenance hierarchy, session roles, tenant isolation, 360-day cycles, reminder deduplication, audit history and reports passed.");
} finally {
  await app.close();
  const businessIds=fixtureBusinesses.map(row=>row.id);
  const userIds=accounts.map(row=>row.id);
  try{
    if(businessIds.length){
      await prisma.$executeRaw`DELETE r FROM maintenance_reminders r JOIN business_maintenance m ON m.id=r.maintenance_id WHERE m.business_id IN (${Prisma.join(businessIds)})`;
      await prisma.$executeRaw`DELETE FROM business_maintenance WHERE business_id IN (${Prisma.join(businessIds)})`;
      await prisma.$executeRaw`DELETE FROM maintenance_rates WHERE scope_id IN (${Prisma.join(businessIds)})`;
    }
    await prisma.auditLog.deleteMany({where:{OR:[{businessId:{in:businessIds}},{userId:{in:userIds}}]}});
    await prisma.loginAttempt.deleteMany({where:{loginId:{in:accounts.map(row=>row.loginId)}}});
    await prisma.session.deleteMany({where:{userId:{in:userIds}}});
    await prisma.userRole.deleteMany({where:{userId:{in:userIds}}});
    await prisma.user.deleteMany({where:{id:{in:userIds}}});
    await prisma.business.deleteMany({where:{id:{in:businessIds}}});
  } finally{await prisma.$disconnect();}
}
