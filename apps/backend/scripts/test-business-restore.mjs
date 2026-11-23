import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { mkdtemp,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { gzipSync, gunzipSync } from "node:zlib";

const database = new URL(process.env.DATABASE_URL);
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.port, "3337");
assert.equal(database.pathname, "/wastage_fixture");
const scratch=await mkdtemp(join(tmpdir(),"goods-keeping-restore-test-"));
process.env.BACKUP_PATH=join(scratch,"backups");
process.env.STORAGE_PATH=join(scratch,"storage");
process.env.BACKUP_PORTABILITY_KEY=randomBytes(32).toString("hex");
const require = createRequire(join(process.cwd(), "package.json"));
const { PrismaClient } = require("@prisma/client");
const argon = require("argon2");
const db = new PrismaClient();
const port = 5097;
const backend = spawn(process.execPath, ["dist/server.js"], {
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", NODE_ENV: "test", LOG_LEVEL: "fatal", COOKIE_SECURE: "false" },
  stdio: "ignore",
});
const endpoint = "http://127.0.0.1:" + port + "/api";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(path, { cookie, method = "GET", body, status = 200 } = {}) {
  const response = await fetch(endpoint + path, {
    method, headers: { "x-portal": "business", ...(cookie && { cookie }), ...(body && { "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  const payload = await response.json();
  assert.equal(response.status, status, path + " " + JSON.stringify(payload));
  return { ...payload, cookie: response.headers.get("set-cookie")?.split(";")[0], status: response.status };
}

let second;
try{
 for(let attempt=0;;attempt++){
   if(attempt===80)throw Error("Backend fixture unavailable");
   try{await request("/health");break;}catch{await pause(150);}
 }
 const nonce=randomUUID().slice(0,8),password="Opening Fixture 9!";
 const [business,other]=await Promise.all(["OPEN-","OTHER-"].map(code=>db.business.create({data:{name:code+nonce,code:code+nonce}})));
 const passwordHash=await argon.hash(password);
 async function login(businessId,role,label){
   const loginId=label+"-"+nonce;
   await db.user.create({data:{businessId,loginId,name:label,passwordHash,userRoles:{create:{role:{connect:{name:role}}}}}});
   return (await request("/auth/login",{method:"POST",body:{loginId,password,portal:"business"}})).cookie;
 }
 const owner=await login(business.id,"OWNER","setupowner"), partner=await login(business.id,"ACCOUNTING_PARTNER","setuppartner");
 const outside=await login(other.id,"OWNER","outsider");
 const api=(path,method,body,status=200,cookie=owner)=>request("/business/"+path,{cookie,method,body,status});
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
 const account=await db.financeAccount.create({data:{businessId:business.id,name:"Test cash",kind:"CASH"}});
 const foreign=await db.financeAccount.create({data:{businessId:other.id,name:"Other cash",kind:"CASH"}});
 const data={date:day,mode:"transfer",contacts:[{name:"Test Supplier",type:"SUPPLIER",state:"GJ"}],goods:[{name:"Test Mango",unit:"BOX"}],balances:[{accountId:account.id,amount:"100.00"}]};
 await api("setup","GET",undefined,403,partner);
 const preview=(await api("setup/preview","POST",data)).data;
 assert.equal(preview.cash,"100.00");assert.equal(preview.issues.length,0);
 const bad=(await api("setup/preview","POST",{...data,contacts:[...data.contacts,...data.contacts],balances:[{accountId:foreign.id,amount:"1"}]})).data;
 assert(bad.issues.some(row=>row.code==="duplicate"));assert(bad.issues.some(row=>row.code==="unknownAccount"));
 const {revision}=(await api("setup","PUT",{revision:null,data})).data;
 await api("setup","PUT",{revision:null,data},409);
 assert.equal((await api("setup","GET",undefined,200,outside)).data.setup,null);
 assert.deepEqual((await api("setup","GET")).data.setup.draft,data);
 await api("setup/finalize","POST",{revision},403);
 await request("/edit-entries/verification",{cookie:owner,method:"POST",body:{password}});
 await api("setup/finalize","POST",{revision});
 await api("setup/finalize","POST",{revision});
 assert.equal(await db.good.count({where:{businessId:business.id}}),1);
 assert.equal(await db.contact.count({where:{businessId:business.id}}),1);
 const voucher=await db.financeVoucher.findFirstOrThrow({where:{businessId:business.id},include:{lines:true}});
 assert.equal(voucher.direction,"OPENING"); assert.equal(voucher.lines[0].amount.toFixed(2),"100.00");
 assert.equal(voucher.lines[0].debit,"CASHBANK:"+account.id);assert.equal(voucher.lines[0].credit,"EQUITY:opening");
 const good=await db.good.findFirstOrThrow({where:{businessId:business.id}});
 const supplier=await db.contact.findFirstOrThrow({where:{businessId:business.id}});
 const customer=await db.contact.create({data:{businessId:business.id,name:"Customer Test",nameKey:"customer test",type:"CUSTOMER",serialNumber:2}});
 await db.masterSerial.update({where:{businessId_kind:{businessId:business.id,kind:"CONTACTS"}},data:{lastNumber:2}});
 const invoice=(kind,party,quantity,weight,extra)=>request("/"+kind,{cookie:owner,method:"POST",status:201,body:{status:"COMPLETED",requestId:randomUUID(),items:[{
   goodId:good.id,contactId:party.id,customerName:party.name,itemName:good.name,rowNumber:1,quantity,weight,rate:10,per:"Q",carateGiven:"N",carateReceived:"N",less:0,...extra}]}});
 await invoice("purchases",supplier,100,500,{sellingRate:15,sellingPer:"Q"});
 const sale=(await invoice("sales",customer,10,50,{})).data;
 await request("/finance/vouchers",{cookie:owner,method:"POST",status:201,body:{date:day,requestId:randomUUID(),direction:"IN",accountId:account.id,
  lines:[{category:"customerPayment",amount:"25",mode:"cash",particulars:"Fixture payment",partyId:customer.id,invoiceId:sale.id}]}});
 await db.financeAccount.delete({where:{id:foreign.id}});
 const sourceLine=await db.salesInvoiceLine.findFirstOrThrow({where:{salesInvoiceId:sale.id}});
 await db.carateTransaction.create({data:{businessId:business.id,lineId:sourceLine.id,direction:"GIVEN",carateType:"CHINA",quantity:2,originalDate:new Date(day),originalTime:new Date()}});
 const backup=(await api("backup","POST",{},201)).data;
 const download=await fetch(endpoint+"/business/backup/"+backup.id+"/download",{headers:{cookie:owner,"x-portal":"business"}});
 assert.equal(download.status,200);
 const archive=Buffer.from(await download.arrayBuffer()).toString("base64");
 await api("backup/"+backup.id+"/allow-restore","POST",{targetCode:other.code},404,outside);
 
 let importEndpoint=endpoint;
 const sendFile=async(operation,confirmedTarget,status,bytes=Buffer.from(archive,"base64"),mode="empty")=>{
   const response=await fetch(importEndpoint+"/business/backup/"+operation,{method:"POST",headers:{cookie:outside,"x-portal":"business","content-type":"application/vnd.goodskeeping.backup","x-backup-mode":mode,...(confirmedTarget&&{"x-backup-target":confirmedTarget})},body:bytes});
   const payload=await response.json();
   assert.equal(response.status,status,JSON.stringify(payload));return payload;
 };
 assert.equal(Buffer.from(archive,"base64").subarray(0,9).toString(),"GKBACKUP3");
 await sendFile("preview",null,200);
 second=spawn(process.execPath,["dist/server.js"],{env:{...process.env,PORT:"5098",HOST:"127.0.0.1",NODE_ENV:"test",LOG_LEVEL:"fatal",COOKIE_SECURE:"false",BACKUP_PATH:process.env.BACKUP_PATH+"-second",STORAGE_PATH:process.env.STORAGE_PATH+"-second"},stdio:"ignore"});
 importEndpoint="http://127.0.0.1:5098/api";
 for(let attempt=0;;attempt++){
   if(attempt===80)throw Error("Second backend unavailable");
   try{if((await fetch(importEndpoint+"/health")).ok)break;}catch{}
   await pause(150);
 }
 const incompatible=Buffer.from(archive,"base64");incompatible[8]=57;
 assert.equal((await sendFile("preview",null,422,incompatible)).code,"BACKUP_UNSUPPORTED");
 const restorePreview=(await sendFile("preview",null,200)).data;
 assert.equal(restorePreview.canRestore,true);
 assert.equal(restorePreview.counts.sales_invoices,1);
 assert.equal(restorePreview.counts.inventory_allocations,1);
 await sendFile("restore",business.id,400);
 const damaged=Buffer.from(archive,"base64");damaged[damaged.length-1]^=1;await sendFile("restore",other.id,422,damaged);
 await sendFile("restore",other.id,200);
 await sendFile("restore",other.id,409);
 const stock=await db.inventoryLot.findFirstOrThrow({where:{businessId:other.id}});
 assert.equal(stock.remainingQuantity.toString(),"90");
 assert.equal(stock.remainingWeight.toString(),"450");
 const restoredSale=await db.salesInvoice.findFirstOrThrow({where:{businessId:other.id}});
 assert.notEqual(restoredSale.id,sale.id);
 const restoredPayment=await db.financeLine.findFirstOrThrow({where:{invoiceId:restoredSale.id}});
 assert.equal(restoredPayment.amount.toString(),"25");
 const targetCash=await db.financeAccount.findFirstOrThrow({where:{businessId:other.id}});
 assert.equal(restoredPayment.debit,"CASHBANK:"+targetCash.id);
 assert.equal(await db.carateTransaction.count({where:{businessId:other.id}}),1);
 assert.equal(await db.salesInvoice.count({where:{businessId:business.id}}),1);
 console.log("PASS authorized cross-business .gkb restore, invoice and FIFO links, payment links, stock, clean target guard and replay prevention");

 const created=(await sendFile("restore",other.id,200,Buffer.from(archive,"base64"),"new")).data.credentials;
 assert(created.loginId&&created.password);
 const newSignIn=await request("/auth/login",{method:"POST",body:{loginId:created.loginId,password:created.password,portal:"business"}});
 const restoredMe=(await request("/auth/me",{cookie:newSignIn.cookie})).data;
 assert.notEqual(restoredMe.business.id,other.id);
 assert.equal(await db.salesInvoice.count({where:{businessId:restoredMe.business.id}}),1);
 await sendFile("restore",other.id,409,Buffer.from(archive,"base64"),"new");

 await sendFile("restore",other.id,403,Buffer.from(archive,"base64"),"replace");
 await request("/edit-entries/verification",{cookie:outside,method:"POST",body:{password}});
 const marker=await db.good.create({data:{businessId:other.id,name:"Keep on failure",nameKey:"keep on failure",serialNumber:100}});
 const original=Buffer.from(archive,"base64");
 const header=original.subarray(0,37);
 const key=createHmac("sha256",Buffer.from(process.env.BACKUP_PORTABILITY_KEY,"hex")).update("Goods Keeping portable backup v3:").update(header.subarray(9,25)).digest();
 const decoder=createDecipheriv("aes-256-gcm",key,header.subarray(25));
 decoder.setAAD(header);decoder.setAuthTag(original.subarray(-16));
 const lines=gunzipSync(Buffer.concat([decoder.update(original.subarray(37,-16)),decoder.final()])).toString().trimEnd().split("\n");
 const integrity=JSON.parse(lines.pop());
 const firstGood=lines.find(line=>JSON.parse(line).table==="goods");
 lines.push(firstGood);integrity.counts.goods++;
 const changed=lines.join("\n")+"\n";
 integrity.sha256=createHash("sha256").update(changed).digest("hex");
 const newHeader=Buffer.concat([header.subarray(0,25),randomBytes(12)]);
 const cipher=createCipheriv("aes-256-gcm",key,newHeader.subarray(25));
 cipher.setAAD(newHeader);
 const malformed=Buffer.concat([newHeader,cipher.update(gzipSync(changed+JSON.stringify(integrity)+"\n")),cipher.final(),cipher.getAuthTag()]);
 await sendFile("restore",other.id,422,malformed,"replace");
 assert(await db.good.findUnique({where:{id:marker.id}}));
 assert(await db.salesInvoice.findUnique({where:{id:restoredSale.id}}));
 // Block replacement at its first tenant-goods deletion, then interrupt that database connection.
 let releaseLock;
 let locked;
 let ready;
 const lockReady=new Promise(resolve=>{ready=resolve;});
 const release=new Promise(resolve=>{releaseLock=resolve;});
 const blockerTx=db.$transaction(async tx=>{
   const [connection]=await tx.$queryRaw`SELECT CONNECTION_ID() AS id`;
   locked=Number(connection.id);
   await tx.$queryRaw`SELECT id FROM goods WHERE id=${marker.id} FOR UPDATE`;
   ready();
   await release;
 },{timeout:20_000});
 await lockReady;
 const pending=sendFile("restore",other.id,500,original,"replace");
 pending.catch(()=>{});
 try{
   let victim;
   for(let attempt=0;attempt<35&&!victim;attempt++){
     const waiting=await db.$queryRaw`SELECT trx_mysql_thread_id AS id FROM information_schema.innodb_trx
       WHERE trx_state='LOCK WAIT' AND trx_query LIKE 'DELETE FROM %goods%' AND trx_query LIKE ${"%"+other.id+"%"}`;
     if(waiting.length===1)victim=Number(waiting[0].id);
     if(!victim)await pause(150);
   }
   assert(Number.isSafeInteger(victim)&&victim>0&&victim!==locked,"failed to locate the test restore connection");
   await db.$executeRawUnsafe("KILL CONNECTION "+victim);
 }finally{
   releaseLock();
   await blockerTx;
 }
 await pending;
 assert(await db.good.findUnique({where:{id:marker.id}}));
 assert(await db.salesInvoice.findUnique({where:{id:restoredSale.id}}));

 const replacement=(await sendFile("restore",other.id,200,original,"replace")).data;
 assert(replacement.safetyBackupId);
 assert.equal(await db.good.findUnique({where:{id:marker.id}}),null);
 assert.equal(await db.user.count({where:{businessId:other.id,loginId:"outsider-"+nonce}}),1);
 await request("/auth/me",{cookie:outside});
 const safety=await fetch(importEndpoint+"/business/backup/"+replacement.safetyBackupId+"/download",{headers:{cookie:outside,"x-portal":"business"}});
 assert.equal(safety.status,200);
 assert.equal((await sendFile("preview",null,200,Buffer.from(await safety.arrayBuffer()))).data.counts.goods,2);
 assert.equal(await db.salesInvoice.count({where:{businessId:business.id}}),1);
 console.log("PASS portable archive, new-business login, replacement safety snapshot, and rollback on duplicate ID and interrupted database connection");

}finally{await db.$disconnect();backend.kill();second?.kill();await rm(scratch,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
