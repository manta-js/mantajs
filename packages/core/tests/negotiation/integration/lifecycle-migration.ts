import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

/** Synthetic disposable PostgreSQL database only. Executes the shipped migrations,
 * including an upgrade seeded before the new migration, and its down/up roundtrip. */
async function main() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.ok(["127.0.0.1","localhost"].includes(url.hostname));
  assert.equal(url.pathname,"/medusa_lifecycle_test");
  const db = new Client({connectionString:url.toString()}); await db.connect();
  const directory=path.resolve("src/modules/b2b-proposition-management/migrations");
  const files=(await readdir(directory)).filter(n=>/^Migration.*\.ts$/.test(n)).sort();
  async function migration(file:string, direction:"up"|"down"="up") {
    const exports=await import(path.join(directory,file));
    const Klass:any=Object.values(exports).find((v:any)=>typeof v === "function" && v.prototype?.up);
    const sql:string[]=[]; const m=Object.create(Klass.prototype); m.addSql=(s:string)=>sql.push(s); await m[direction]();
    for (const statement of sql) await db.query(statement);
  }
  async function reset(){await db.query('drop schema public cascade; create schema public;');}
  await reset();
  for(const file of files) await migration(file);
  const cols=(await db.query("select column_name,is_nullable,column_default from information_schema.columns where table_name='b2b_proposition' and column_name in ('stage','engaged_at','customer_id','follow_up_state')")).rows;
  assert.equal(cols.find(c=>c.column_name==="customer_id").is_nullable,"YES");
  assert.equal(cols.find(c=>c.column_name==="stage").column_default,"'preparation'::text");
  await reset();
  for(const file of files.slice(0,-1)) await migration(file);
  const cases=[
    ["private","merchant","draft",null,[],"preparation",null],
    ["edited","merchant","draft",{items:[]},[],"negotiation",null],
    ["history","merchant","draft",null,[{action:"published",created_at:"2026-11-01T10:00:00Z"}],"negotiation","2026-11-01T10:00:00.000Z"],
    ["customer","customer","requested",null,[{action:"requested",created_at:"2026-11-02T10:00:00Z"}],"negotiation","2026-11-02T10:00:00.000Z"],
    ["refused","merchant","customer_rejected",null,[],"closed",null],
    ["ordered","merchant","confirmed",null,[],"ordered",null],
    ["badtime","merchant","draft",null,[{action:"published",created_at:"bad date"}],"negotiation",null],
  ];
  for(const [id,origin,status,snapshot,history] of cases) await db.query(`insert into b2b_proposition (id,company_id,customer_id,draft_order_id,origin,status,published_snapshot,history) values ($1,'company','customer',$1,$2,$3,$4,$5)`,[id,origin,status,snapshot?JSON.stringify(snapshot):null,JSON.stringify(history)]);
  await migration(files.at(-1)!);
  for(const [id,,,,,stage,at] of cases){
    const row=(await db.query("select * from b2b_proposition where id=$1",[id])).rows[0];
    assert.equal(row.stage,stage,String(id)); assert.equal(row.engaged_at?.toISOString()??null,at,String(id));
    if(id==="private"){assert.equal(row.follow_up_state,"inactive");assert.equal(row.follow_up_action,null);}
  }
  await db.query(`insert into b2b_proposition (id,company_id,customer_id,draft_order_id) values ('no_contact','company',null,'no_contact')`);
  await migration(files.at(-1)!,"down"); await migration(files.at(-1)!);
  assert.equal((await db.query("select customer_id from b2b_proposition where id='no_contact'")).rows[0].customer_id,null);
  await db.end(); console.log(JSON.stringify({fresh:true,upgrade_cases:cases.length,nullable_contact:true,down_up:true}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
