import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, scrypt } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, appendFile, rm, stat, mkdir, readFile, writeFile, link, rename, open } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { createGzip, gunzip } from "node:zlib";
import { Prisma } from "@prisma/client";
import argon2 from "argon2";
import { requireEditVerification } from "./edit-verification.routes.js";
import { lockMasterBusiness } from "../services/master-lock.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { env } from "../config/env.js";
import { prisma } from "../config/database.js";
import { requireBusinessUser } from "../middleware/auth.middleware.js";
import { auditMutation } from "../services/activity.service.js";
import { ConflictError } from "../utils/errors.js";
import { sendError, sendSuccess } from "../utils/response.js";
import { clearRestoreTarget,requireCleanRestoreTarget,restoreArchive,type ArchiveRows } from "../services/business-restore.service.js";
import { requireOwner } from "./business-setup.routes.js";


const deriveKey=promisify(scrypt);
const decompress=promisify(gunzip);
const applicationVersion: string=createRequire(__filename)("../../package.json").version;
const legacyMagic=Buffer.from("GKBACKUP1");
const managedMagic=Buffer.from("GKBACKUP2");
const portableMagic=Buffer.from("GKBACKUP3");
const createdAction="BUSINESS_BACKUP_CREATED";

async function installationKey() {
  const location=join(env.STORAGE_PATH,"backup-key");
  await mkdir(location,{recursive:true,mode:0o700});
  const path=join(location,"archive.key");
  let key:Buffer;
  try {key=await readFile(path);} catch(error){
    if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;
    const temporary=await mkdtemp(join(location,"key-"));
    try{
      const candidate=join(temporary,"archive.key");
      await writeFile(candidate,randomBytes(32),{flag:"wx",mode:0o600});
      try{await link(candidate,path);}catch(linkError){
        if((linkError as NodeJS.ErrnoException).code!=="EEXIST")throw linkError;
      }
      key=await readFile(path);
    }finally{await rm(temporary,{recursive:true,force:true});}
  }
  if(key.length!==32)throw Error("Invalid backup encryption key.");
  return key;
}

async function archiveKey(salt:Buffer,businessId?:string) {
  const key=businessId===undefined&&env.BACKUP_PORTABILITY_KEY?Buffer.from(env.BACKUP_PORTABILITY_KEY,"hex"):await installationKey();
  const derived=createHmac("sha256",key).update(businessId===undefined?"Goods Keeping portable backup v3:":"Goods Keeping backup v2:"+businessId).update(salt).digest();
  key.fill(0);
  return derived;
}
const direct=["user_permissions","goods","contacts","purchase_invoices","purchase_invoice_lines","sales_invoices","sales_invoice_lines",
  "inventory_lots","inventory_allocations","balance_items","carate_transactions","finance_accounts","finance_vouchers"] as const;
const exportsFor=(id:string)=>[
  ...direct.map(table=>({table,sort:"id",query:Prisma.sql`SELECT * FROM ${Prisma.raw(table)} WHERE business_id=${id}`})),
  {table:"users",sort:"id",query:Prisma.sql`SELECT id, business_id, login_id, email, phone, name, is_active, is_deleted, created_at, updated_at,
    partner_tabs, profile_photo FROM users WHERE business_id=${id}`},
  {table:"user_roles",sort:"id",query:Prisma.sql`SELECT ur.*, r.name AS role_name FROM user_roles ur JOIN roles r ON ur.role_id=r.id JOIN users u ON ur.user_id=u.id WHERE u.business_id=${id}`},
  {table:"master_serials",sort:"kind",query:Prisma.sql`SELECT * FROM master_serials WHERE business_id=${id}`},
  {table:"finance_requests",sort:"request_id",query:Prisma.sql`SELECT * FROM finance_requests WHERE business_id=${id}`},
  {table:"finance_lines",sort:"id",query:Prisma.sql`SELECT l.* FROM finance_lines l JOIN finance_vouchers v ON v.id=l.voucher_id WHERE v.business_id=${id}`},
  {table:"wastage_movements",sort:"id",query:Prisma.sql`SELECT m.* FROM wastage_movements m JOIN balance_items b ON b.id=m.balance_item_id WHERE b.business_id=${id}`},
  {table:"business_setups",sort:"business_id",query:Prisma.sql`SELECT * FROM business_setups WHERE business_id=${id}`},
  {table:"audit_logs",sort:"id",query:Prisma.sql`SELECT id,business_id,user_id,actor_name,actor_role,action,module,description,entity_type,entity_id,created_at FROM audit_logs WHERE business_id=${id}`},
];

const encode=(value:unknown)=>JSON.stringify(value,(_,v)=>typeof v==="bigint"?v.toString():v)+"\n";
async function* records(tx:Prisma.TransactionClient,business:object,id:string,safety=false) {
  const hash=createHash("sha256");
  const counts:Record<string,number>={};
  let uncompressed=0;
  function bounded(line:string){
    uncompressed+=Buffer.byteLength(line);
    if(safety&&uncompressed>32*1024*1024)throw new ConflictError("The safety backup is too large to restore.");
    return line;
  }
  const manifest=encode({type:"manifest",version:1,application:"Goods Keeping",applicationVersion,createdAt:new Date(),business});
  hash.update(manifest);
  yield bounded(manifest);
  for(const {table,sort,query} of exportsFor(id)){
    counts[table]=0;
    for(let offset=0;;offset+=250){
      const rows=await tx.$queryRaw<Record<string,unknown>[]>`SELECT * FROM (${query}) scoped ORDER BY ${Prisma.raw(sort)} LIMIT 250 OFFSET ${offset}`;
      for(const row of rows){
        const line=encode({type:"row",table,row});
        hash.update(line);
        counts[table]++;
        yield bounded(line);
      }
      if(rows.length<250)break;
    }
  }
  yield bounded(encode({type:"integrity",counts,sha256:hash.digest("hex")}));
}

type StoredBackup={id:string;name:string;size:number;path:string};

async function saveArchive(tx:Prisma.TransactionClient,businessId:string,safety=false):Promise<StoredBackup>{
  const directory=join(env.BACKUP_PATH,businessId);
  await mkdir(directory,{recursive:true,mode:0o700});
  const temporary=await mkdtemp(join(directory,"pending-"));
  try{
    const path=join(temporary,"snapshot.gkb");
    const salt=randomBytes(16),iv=randomBytes(12);
    const header=Buffer.concat([portableMagic,salt,iv]);
    const key=await archiveKey(salt);
    const cipher=createCipheriv("aes-256-gcm",key,iv);
    key.fill(0);
    cipher.setAAD(header);
    await appendFile(path,header,{flag:"wx",mode:0o600});
    const business=await tx.business.findUniqueOrThrow({where:{id:businessId}});
    await pipeline(Readable.from(records(tx,business,businessId,safety)),createGzip(),cipher,createWriteStream(path,{flags:"a"}),{signal:AbortSignal.timeout(240_000)});
    await appendFile(path,cipher.getAuthTag());
    const {size}=await stat(path);
    if(safety&&size>8*1024*1024)throw new ConflictError("The safety backup is too large to restore.");
    const id=randomUUID();
    const name="GoodsKeeping_"+(business.code.replace(/[^a-z0-9_-]/gi,"_")||"Business")+"_"+new Date().toISOString().slice(0,10)+"_"+id.slice(0,8)+".gkb";
    const destination=join(directory,id+".gkb");
    if(safety){
      const file=await open(path,"r+");
      try{await file.sync();}finally{await file.close();}
    }
    await rename(path,destination);
    if(safety&&process.platform==="linux"){
      const parent=await open(directory,"r");
      try{await parent.sync();}finally{await parent.close();}
    }
    return {id,name,size,path:destination};
  }finally{await rm(temporary,{recursive:true,force:true}).catch(()=>undefined);}
}

function recordBackup(tx:Prisma.TransactionClient,request:FastifyRequest,backup:StoredBackup,safety=false){
  return auditMutation(tx,request,"backup",createdAction,"backup",backup.id,{name:backup.name,size:backup.size,stored:true,safety});
}

export async function businessBackupRoutes(app:FastifyInstance){
  app.addContentTypeParser("application/vnd.goodskeeping.backup",{parseAs:"buffer"},(_req,body,done)=>done(null,body));
  const active=new Set<string>();
  const owner=[requireBusinessUser,requireOwner];
  app.get("/business/backup",{preHandler:owner},async(req,reply)=>{
    const businessId=req.userSession!.businessId!;
    reply.header("Cache-Control","no-store");
    return sendSuccess(reply,await prisma.auditLog.findMany({where:{businessId,module:"backup",action:createdAction},orderBy:[{createdAt:"desc"},{id:"desc"}],
      select:{id:true,entityId:true,createdAt:true,metadata:true}}));
  });
  for(const operation of ["preview","restore"])app.post("/business/backup/"+operation,{preHandler:owner,bodyLimit:12_000_000},async(req,reply)=>{
    const binary=Buffer.isBuffer(req.body)?req.body:undefined;
    const input=z.object({archive:z.string().min(72).max(11_200_000),passphrase:z.string().min(16).max(256).optional(),confirmedTarget:z.string().uuid().optional(),mode:z.enum(["empty","new","replace"]).optional()}).safeParse(req.body);
    if(!binary&&!input.success)return sendError(reply,"Invalid archive preview request.",400);
    const options=input.success?input.data:undefined;
    const bytes=binary??Buffer.from(options!.archive,"base64");
    const managed=bytes.subarray(0,9).equals(managedMagic);
    const portable=bytes.subarray(0,9).equals(portableMagic);
    if(bytes.length<54||bytes.length>8*1024*1024)return sendError(reply,"Invalid backup size.",422,"BACKUP_INVALID_SIZE");
    if(!managed&&!portable&&!bytes.subarray(0,9).equals(legacyMagic))return sendError(reply,"Unsupported backup format.",422,"BACKUP_UNSUPPORTED");
    let decoded:{business:{id:string;name:string;code:string;email?:string|null;phone?:string|null;address?:string|null};createdAt:string;version:number;applicationVersion?:string;counts:Record<string,number>;rows:ArchiveRows};
    const target=req.userSession!.businessId!;
    const applying=operation==="restore";
    const mode=binary?req.headers["x-backup-mode"]??"empty":options?.mode??"empty";
    if(mode!=="empty"&&mode!=="new"&&mode!=="replace")return sendError(reply,"Invalid restore mode.",400);
    if(applying&&(binary?req.headers["x-backup-target"]:options?.confirmedTarget)!==target)return sendError(reply,"Confirm the signed-in business before restoring.",400);
    if(applying&&mode==="replace")await requireEditVerification(req);
    const digest=createHash("sha256").update(bytes).digest("base64url");
    const grants=managed?await prisma.auditLog.findMany({where:{module:"backup",action:"BUSINESS_BACKUP_RESTORE_ALLOWED",
      createdAt:{gte:new Date(Date.now()-86_400_000)},AND:[{metadata:{path:"$.targetId",equals:target}},{metadata:{path:"$.digest",equals:digest}}]},select:{businessId:true}}):[];
    const source=grants[0]?.businessId??target;
    try{
      const header=bytes.subarray(0,37),salt=header.subarray(9,25),iv=header.subarray(25,37);
      if(!managed&&!portable&&!options?.passphrase) return sendError(reply,"This older archive requires its original passphrase.",422,"BACKUP_LEGACY");
      const key=portable?await archiveKey(salt):managed?await archiveKey(salt,source):await deriveKey(options?.passphrase!,salt,32) as Buffer;
      const decipher=createDecipheriv("aes-256-gcm",key,iv);
      key.fill(0);
      decipher.setAAD(header);
      decipher.setAuthTag(bytes.subarray(-16));
      const plaintext=await decompress(Buffer.concat([decipher.update(bytes.subarray(37,-16)),decipher.final()]),{maxOutputLength:32*1024*1024});
      const first=plaintext.indexOf(10),last=plaintext.lastIndexOf(10,plaintext.length-2);
      if(first<0||last<first||plaintext.at(-1)!==10)throw Error("Invalid archive structure");
      const manifest=JSON.parse(plaintext.subarray(0,first).toString("utf8"));
      const integrity=JSON.parse(plaintext.subarray(last+1,plaintext.length-1).toString("utf8"));
      if(manifest.type!=="manifest"||manifest.version!==1||manifest.application!=="Goods Keeping"||integrity.type!=="integrity"||
        integrity.sha256!==createHash("sha256").update(plaintext.subarray(0,last+1)).digest("hex"))throw Error("Invalid archive integrity");
      const allowed=new Set(exportsFor(req.userSession!.businessId!).map(entry=>entry.table));
      const counts:Record<string,number>=Object.fromEntries([...allowed].map(table=>[table,0]));
      const rows:ArchiveRows=new Map();
      for(let cursor=first+1;cursor<=last;){
        const end=plaintext.indexOf(10,cursor);
        if(end<cursor||end>last)throw Error("Invalid record boundary");
        const record=JSON.parse(plaintext.subarray(cursor,end).toString("utf8"));
        if(record.type!=="row"||!allowed.has(record.table)||!record.row||typeof record.row!=="object")throw Error("Invalid record");
        counts[record.table]++;
        const list=rows.get(record.table)??[];
        if(!rows.has(record.table))rows.set(record.table,list);
        list.push(record.row);
        cursor=end+1;
      }
      if(Object.keys(integrity.counts).length!==allowed.size||Object.entries(counts).some(([table,count])=>integrity.counts[table]!==count))
        throw Error("Invalid record counts");
      const business=z.object({id:z.string().uuid(),name:z.string().min(1).max(255),code:z.string().max(50),email:z.string().max(255).nullish(),phone:z.string().max(50).nullish(),address:z.string().max(65535).nullish()}).parse(manifest.business);
      if(managed&&business.id!==source)throw Error("Archive source does not match authorization.");
      const createdAt=z.string().datetime().parse(manifest.createdAt);
      decoded={business,createdAt,version:manifest.version,applicationVersion:typeof manifest.applicationVersion==="string"?manifest.applicationVersion:undefined,counts,rows};
    }catch(error){
      req.log.info({errorType:error instanceof Error?error.name:"unknown",archiveFormat:portable?3:managed?2:1},"Backup verification failed");
      return sendError(reply,"Could not verify this backup.",422,managed?"BACKUP_OLDER_MANAGED":"BACKUP_UNREADABLE");
    }
    const {rows,...preview}=decoded;
    reply.header("Cache-Control","no-store");
    if(!applying){
      const canRestore=await requireCleanRestoreTarget(prisma,target).then(()=>true).catch(error=>{
        if(error instanceof ConflictError)return false;
        throw error;
      });
      const targetBusiness=await prisma.business.findUniqueOrThrow({where:{id:target},select:{name:true}});
      return sendSuccess(reply,{...preview,target,targetName:targetBusiness.name,canRestore,size:bytes.length});
    }
    let safetyBackup:StoredBackup|undefined;
    try{
      const result=await prisma.$transaction(async tx=>{
        const session=req.userSession!;
        await lockMasterBusiness(tx,target);
        let destination=target;
        let actorId=session.userId;
        let credentials:{loginId:string;password:string;businessName:string}|undefined;
        if(mode==="new"){
          const repeated=await tx.auditLog.findFirst({where:{businessId:target,action:"BUSINESS_BACKUP_RESTORED_AS_NEW",metadata:{path:"$.digest",equals:digest}},select:{id:true}});
          if(repeated)throw new ConflictError("This backup already created a business from this account.");
          const suffix=randomUUID().replaceAll("-","").slice(0,16);
          const newBusiness=await tx.business.create({data:{name:preview.business.name,code:"RESTORED-"+suffix,
            email:preview.business.email,phone:preview.business.phone,address:preview.business.address}});
          const password=randomBytes(24).toString("base64url")+"!9a";
          const loginId="restore-"+suffix;
          const newOwner=await tx.user.create({data:{businessId:newBusiness.id,name:session.name,loginId,
            passwordHash:await argon2.hash(password),userRoles:{create:{role:{connect:{name:"OWNER"}}}}}});
          destination=newBusiness.id;actorId=newOwner.id;
          credentials={loginId,password,businessName:newBusiness.name};
        }else if(mode==="replace"){
          safetyBackup=await saveArchive(tx,target,true);
          await recordBackup(tx,req,safetyBackup,true);
          await clearRestoreTarget(tx,target);
        }
        const restored=await restoreArchive(tx,destination,actorId,preview.business.id,rows,mode==="replace");
        if(mode==="new")await auditMutation(tx,req,"backup","BUSINESS_BACKUP_RESTORED_AS_NEW","business",destination,{source:preview.business,digest});
        await tx.auditLog.create({data:{businessId:destination,userId:actorId,actorName:session.name,actorRole:"OWNER",module:"backup",
          action:"BUSINESS_BACKUP_RESTORED",description:"Business archive restored",entityType:"business",entityId:destination,
          metadata:{source:preview.business,restored,mode,...(safetyBackup&&{safetyBackupId:safetyBackup.id})}}});
        return {restored,credentials,safetyBackupId:safetyBackup?.id};
      },{timeout:250_000,isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      return sendSuccess(reply,result);
    }catch(error){
      // A commit with an ambiguous network outcome must never lose its recorded safety file.
      if(safetyBackup){
        const snapshot=safetyBackup;
        await prisma.auditLog.findFirst({where:{businessId:target,entityId:snapshot.id,action:createdAction},select:{id:true}})
          .then(record=>record?undefined:rm(snapshot.path,{force:true})).catch(()=>undefined);
      }
      throw error;
    }
  });
  app.post<{Params:{id:string}}>("/business/backup/:id/allow-restore",{preHandler:owner,bodyLimit:4096},async(req,reply)=>{
    const id=z.string().uuid().safeParse(req.params.id);
    const input=z.object({targetCode:z.string().trim().min(1).max(50)}).strict().safeParse(req.body);
    if(!id.success||!input.success)return sendError(reply,"Enter the destination business code.",400);
    const businessId=req.userSession!.businessId!;
    const record=await prisma.auditLog.findFirst({where:{businessId,module:"backup",action:createdAction,entityId:id.data},select:{metadata:true}});
    if(!z.object({stored:z.literal(true)}).safeParse(record?.metadata).success)return sendError(reply,"Backup not found.",404);
    const target=await prisma.business.findFirst({where:{code:input.data.targetCode,isActive:true,isDeleted:false,id:{not:businessId}},select:{id:true}});
    if(!target)return sendError(reply,"Destination business code was not found.",404);
    const path=join(env.BACKUP_PATH,businessId,id.data+".gkb");
    const hash=createHash("sha256");
    try{for await(const chunk of createReadStream(path))hash.update(chunk);}
    catch(error){
      if((error as NodeJS.ErrnoException).code==="ENOENT")return sendError(reply,"Backup file is unavailable.",404);
      throw error;
    }
    await prisma.$transaction(tx=>auditMutation(tx,req,"backup","BUSINESS_BACKUP_RESTORE_ALLOWED","backup",id.data,{targetId:target.id,digest:hash.digest("base64url")}));
    return sendSuccess(reply.header("Cache-Control","no-store"),{allowed:true});
  });
  app.get<{Params:{id:string}}>("/business/backup/:id/download",{preHandler:owner},async(req,reply)=>{
    const id=z.string().uuid().safeParse(req.params.id);
    if(!id.success)return sendError(reply,"Backup not found.",404);
    const businessId=req.userSession!.businessId!;
    const record=await prisma.auditLog.findFirst({where:{businessId,module:"backup",action:createdAction,entityId:id.data},select:{metadata:true}});
    const metadata=z.object({stored:z.literal(true),name:z.string().regex(/^[a-zA-Z0-9_-]+\.gkb$/)}).safeParse(record?.metadata);
    if(!metadata.success)return sendError(reply,"Backup not found.",404);
    const path=join(env.BACKUP_PATH,businessId,id.data+".gkb");
    const info=await stat(path).catch(error=>{
      if((error as NodeJS.ErrnoException).code==="ENOENT")return null;
      throw error;
    });
    if(!info?.isFile())return sendError(reply,"Backup file is unavailable.",404);
    return reply.header("Cache-Control","no-store").header("Content-Disposition",'attachment; filename="'+metadata.data.name+'"')
      .header("Content-Length",info.size).type("application/octet-stream").send(createReadStream(path));
  });
  app.post("/business/backup",{preHandler:owner,bodyLimit:4096},async(req,reply)=>{
    if(!z.object({}).strict().safeParse(req.body).success)return sendError(reply,"Invalid backup request.",400);
    const businessId=req.userSession!.businessId!;
    if(active.has(businessId)||active.size>=3)return sendError(reply,"A backup is already running. Try again later.",409);
    active.add(businessId);
    let snapshot:StoredBackup|undefined;
    try{
      await prisma.$transaction(async tx=>{
        snapshot=await saveArchive(tx,businessId);
        await recordBackup(tx,req,snapshot);
      },{timeout:250_000,isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      const {id,name,size}=snapshot!;
      reply.header("Cache-Control","no-store");
      return sendSuccess(reply,{id,name,size},"Backup created",201);
    }catch(error){
      if(snapshot){
        const saved=snapshot;
        await prisma.auditLog.findFirst({where:{businessId,entityId:saved.id,action:createdAction},select:{id:true}})
          .then(record=>record?undefined:rm(saved.path,{force:true})).catch(()=>undefined);
      }
      throw error;
    }finally{active.delete(businessId);}
  });
}

