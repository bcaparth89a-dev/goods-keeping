import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import argon2 from "argon2";
import { Prisma } from "@prisma/client";
import { prisma } from "../dist/config/database.js";
import { authRoutes } from "../dist/routes/auth.routes.js";
import { BUSINESS_INSTRUCTIONS_VERSION, instructionsRoutes } from "../dist/routes/instructions.routes.js";
import { AppError } from "../dist/utils/errors.js";

const database=new URL(process.env.DATABASE_URL);
assert(["localhost","127.0.0.1"].includes(database.hostname),"Use a local test database.");
const app=Fastify();
app.setErrorHandler((error,_request,reply)=>{
  if(error instanceof AppError)return reply.code(error.statusCode).send({error:error.message});
  throw error;
});
await app.register(cookie);
await app.register(authRoutes);
await app.register(instructionsRoutes);
const prefix="instructions-test-"+randomUUID();
const password=randomUUID()+"#Test";
const passwordHash=await argon2.hash(password);
const businesses=[];
const users=[];
const endpoint="/business/instructions";
const version=BUSINESS_INSTRUCTIONS_VERSION;

async function makeBusiness(name){
  const record=await prisma.business.create({data:{name:prefix+" "+name,code:prefix.slice(-23)+name}});
  businesses.push(record.id);
  return record.id;
}
async function makeUser(role,businessId,key){
  const record=await prisma.user.create({data:{name:key,loginId:prefix+"-"+key,passwordHash,businessId,
    userRoles:{create:{role:{connect:{name:role}}}}}});
  users.push(record);
  return record;
}
async function login(user,portal="business"){
  const result=await app.inject({method:"POST",url:"/auth/login",payload:{loginId:user.loginId,password,portal}});
  assert.equal(result.statusCode,200,result.payload);
  return {cookie:result.cookies.map(value=>value.name+"="+value.value).join("; "),"x-portal":portal};
}
async function check(headers,url=endpoint,code=200,options={}){
  const result=await app.inject({url,headers,...options});
  assert.equal(result.statusCode,code,result.payload);
  return result.json().data;
}
const accept=(headers,payload={version,read:true},code=200)=>check(headers,endpoint+"/acknowledge",code,{method:"POST",payload});

try{
  const first=await makeBusiness("first"),second=await makeBusiness("second");
  const owner=await makeUser("OWNER",first,"owner"), partner=await makeUser("ACCOUNTING_PARTNER",first,"partner"),
    anotherOwner=await makeUser("OWNER",second,"other"), admin=await makeUser("PLATFORM_ADMIN",null,"admin");
  const ownerSession=await login(owner),partnerSession=await login(partner),otherSession=await login(anotherOwner);
  await check({},endpoint,401);
  await check(await login(admin,"admin"),endpoint,403);
  assert.deepEqual(await check(ownerSession),{version,acknowledged:false});
  await accept(ownerSession,{version,read:false},422);
  await accept(ownerSession,{version,read:true,userId:partner.id,businessId:second},422);

  await prisma.$executeRaw`INSERT INTO business_instruction_acknowledgements(business_id,user_id,version)
    VALUES (${first},${partner.id},'previous-edition')`;
  assert.deepEqual(await check(partnerSession),{version,acknowledged:false});
  await accept(partnerSession,{version:"previous-edition",read:true},409);
  await Promise.all([accept(ownerSession),accept(ownerSession)]);
  assert.deepEqual(await check(ownerSession),{version,acknowledged:true});
  assert.deepEqual(await check(partnerSession),{version,acknowledged:false});
  assert.deepEqual(await check(otherSession),{version,acknowledged:false});
  await check(ownerSession,"/auth/logout",200,{method:"POST"});
  assert.deepEqual(await check(await login(owner)),{version,acknowledged:true});
  await accept(partnerSession);
  assert.deepEqual(await check(await login(partner)),{version,acknowledged:true});

  const rows=await prisma.$queryRaw`SELECT version,user_id FROM business_instruction_acknowledgements WHERE business_id=${first}`;
  assert.equal(rows.filter(row=>row.version===version&&row.user_id===owner.id).length,1);
  assert.equal(rows.filter(row=>row.user_id===partner.id).length,2);
  console.log("Instructions checks passed for owner, accounting partner, account isolation, concurrent retries, sign-out, and older versions.");
} finally {
  await app.close();
  const ids=users.map(user=>user.id);
  try{
    if(businesses.length)await prisma.$executeRaw`DELETE FROM business_instruction_acknowledgements WHERE business_id IN (${Prisma.join(businesses)})`;
    await prisma.auditLog.deleteMany({where:{OR:[{businessId:{in:businesses}},{userId:{in:ids}}]}});
    await prisma.loginAttempt.deleteMany({where:{loginId:{in:users.map(user=>user.loginId)}}});
    await prisma.session.deleteMany({where:{userId:{in:ids}}});
    await prisma.userRole.deleteMany({where:{userId:{in:ids}}});
    await prisma.user.deleteMany({where:{id:{in:ids}}});
    await prisma.business.deleteMany({where:{id:{in:businesses}}});
  } finally {await prisma.$disconnect();}
}
