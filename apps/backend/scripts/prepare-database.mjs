import { readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { Prisma, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ errorFormat: "minimal" });
const directory = new URL("../prisma/patches/", import.meta.url);
const verifyOnly = process.argv.includes("--check");
const identifier = "`([a-zA-Z0-9_]+)`";

function plan(sql, file) {
  return sql.replace(/^\s*--[^\r\n]*/gm, "").split(";").map(text => text.trim()).filter(Boolean).flatMap(statement => {
    const create = new RegExp("^CREATE TABLE " + identifier + "\\s*\\([\\s\\S]+\\) DEFAULT CHARACTER SET [a-zA-Z0-9_]+ COLLATE [a-zA-Z0-9_]+$", "i").exec(statement);
    if (create) return [{ kind:"table", table:create[1], statement }];
    const alter = new RegExp("^ALTER TABLE " + identifier + "\\s+([\\s\\S]+)$", "i").exec(statement);
    if (alter) {
      const [, table, changes] = alter;
      const contactType = "enum('CUSTOMER','SUPPLIER','BOTH','WORKER','OTHER')";
      if (table === "contacts" && changes === "MODIFY COLUMN `type` " + contactType.replace("enum", "ENUM") + " NULL") {
        return [{ kind:"columnType", table, name:"type", expected:contactType, statement }];
      }
      const columns = changes.split(/,\s*(?=ADD COLUMN\s)/i);
      const result = columns.map(change => {
        const column = new RegExp("^ADD COLUMN " + identifier + "\\s+(?:(?:JSON|MEDIUMTEXT|VARCHAR\\((?:80|90)\\)) NULL|INT NOT NULL DEFAULT 0|VARCHAR\\(36\\) NOT NULL DEFAULT '')$", "i").exec(change);
        if (column) return { kind:"column", table, name:column[1], statement:"ALTER TABLE `"+table+"` "+change };
        const index = new RegExp("^ADD UNIQUE INDEX " + identifier + " \\(\x60business_id\x60, \x60invoice_number\x60, \x60invoice_revision\x60\\)$", "i").exec(change);
        if (index) return { kind:"index", table, name:index[1], statement:"ALTER TABLE \x60"+table+"\x60 "+change };
        const foreign = new RegExp("^ADD CONSTRAINT " + identifier + " FOREIGN KEY \\(\\s*" + identifier + "\\s*\\) REFERENCES " + identifier + "\\s*\\(\\s*" + identifier + "\\s*\\) ON DELETE RESTRICT ON UPDATE CASCADE$", "i").exec(change);
        if (foreign) return { kind:"foreign", table, name:foreign[1], statement:"ALTER TABLE `"+table+"` "+change };
        throw new Error("Unsupported schema statement in "+file);
      });
      return result;
    }
    throw new Error("Unsupported schema statement in "+file);
  });
}

async function inspect(tx) {
  const fields = await tx.$queryRaw`SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, COLUMN_TYPE AS columnType
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()`;
  const keys = await tx.$queryRaw`SELECT TABLE_NAME AS tableName, CONSTRAINT_NAME AS name
    FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='FOREIGN KEY'`;
  const indexes = await tx.$queryRaw`SELECT TABLE_NAME AS tableName, INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND NON_UNIQUE=0`;
  return {
    index: new Set(indexes.map(key=>key.tableName+"."+key.name)),
    tables: new Set(fields.map(field=>field.tableName)),
    columns: new Set(fields.map(field=>field.tableName+"."+field.columnName)),
    columnType: new Map(fields.map(field=>[field.tableName+"."+field.columnName,field.columnType])),
    foreign: new Set(keys.map(key=>key.tableName+"."+key.name)),
  };
}

try {
  const names=(await readdir(directory)).filter(name=>/^\d{3}-.+\.sql$/.test(name)&&Number(name.slice(0,3))>=8).sort();
  for(const prefix of ["008-","009-","010-","012-","013-","014-","015-","016-"]) {
    if(!names.some(name=>name.startsWith(prefix)))throw new Error("Missing required schema patch "+prefix.slice(0,3));
  }
  const patches=await Promise.all(names.map(async name=>({name,operations:plan(await readFile(new URL(name,directory),"utf8"),name)})));
  await prisma.$transaction(async tx=>{
    const [lock]=await tx.$queryRaw`SELECT GET_LOCK(CONCAT('gk-schema-', SHA1(DATABASE())),30) AS acquired`;
    if(Number(lock.acquired)!==1)throw new Error("Could not lock the Goods Keeping schema for startup");
    try {
      let schema=await inspect(tx);
      if(!verifyOnly&&schema.tables.size===0){
        console.log("Initializing an empty Goods Keeping database.");
        execFileSync(process.execPath,["node_modules/prisma/build/index.js","db","push","--skip-generate"],{stdio:["ignore","ignore","ignore"],timeout:90000});
        schema=await inspect(tx);
      }
      if(!verifyOnly)for(const {name,operations} of patches)for(const operation of operations){
        const key=operation.table+"."+operation.name;
        if(operation.kind==="columnType" && schema.columnType.get(key)===operation.expected)continue;
        if(operation.kind==="table"?schema.tables.has(operation.table):operation.kind!=="columnType"&&schema[operation.kind==="column"?"columns":operation.kind].has(key))continue;
        await tx.$executeRawUnsafe(operation.statement);
        console.log("Applied "+name+" ("+(operation.name??operation.table)+").");
        schema=await inspect(tx);
      }
      const missingBusinessTables=patches.filter(p=>/^(015|016)-/.test(p.name)).flatMap(p=>p.operations).filter(p=>!schema.tables.has(p.table));
    if(missingBusinessTables.length)throw new Error("Required maintenance or instructions tables are missing.");
    const missingIndexes = patches.flatMap(patch => patch.operations)
      .filter(operation => operation.kind === "index" && !schema.index.has(operation.table+"."+operation.name));
    if (missingIndexes.length) throw new Error("Required database indexes are missing.");
    if (patches.some(patch=>patch.operations.some(operation=>operation.kind==="columnType" &&
      schema.columnType.get(operation.table+"."+operation.name)!==operation.expected))) {
      throw new Error("Required database column types are missing.");
    }
    const missing=Prisma.dmmf.datamodel.models.flatMap(model=>{
        const table=model.dbName??model.name;
        return model.fields.filter(field=>field.kind!=="object").map(field=>table+"."+(field.dbName??field.name)).filter(key=>!schema.columns.has(key));
      });
      if(missing.length)throw new Error("Required schema is incomplete. Missing "+missing.slice(0,10).join(", ")+". See the database setup in README.md.");
      console.log("Goods Keeping database schema is ready.");
    } finally {
      await tx.$queryRaw`SELECT RELEASE_LOCK(CONCAT('gk-schema-', SHA1(DATABASE())))`;
    }
  },{timeout:120000,isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
} catch(error) {
  console.error("Database startup check failed:",error?.code ? error.code+(error.meta?.code ? " (MySQL "+error.meta.code+")" : "") : error?.message??"Unknown error");
  process.exitCode=1;
} finally {
  await prisma.$disconnect();
}
