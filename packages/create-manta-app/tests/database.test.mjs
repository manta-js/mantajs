import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareDatabase,formatConnectionString} from '../src/medusa/create-db.mjs';
function clientFactory({existing=false,failCreate=false,failConnect=false}={}){
 const calls=[];
 class Client{
  constructor(options){this.options=options;calls.push({constructor:options});}
  async connect(){calls.push({connect:this.options.database||this.options.connectionString});if(failConnect)throw new Error('postgres://sensitive:credential@host/db');}
  async end(){calls.push({end:true});}
  escapeIdentifier(name){return '"'+name.replaceAll('"','""')+'"';}
  async query(sql,args){calls.push({sql,args});if(sql.startsWith('CREATE')&&failCreate)throw new Error('internal credentials must stay hidden');return {rowCount:existing?1:0};}
 }
 return {Client,calls};
}
test('fork creates a dedicated local database using maintenance discovery and closes clients',async()=>{
 const {Client,calls}=clientFactory();
 const result=await prepareDatabase({dbName:'manta_shop',host:'127.0.0.1',port:5438,user:'merchant',password:'private',Client});
 assert.equal(result.created,true);assert.equal(result.databaseName,'manta_shop');
 assert.ok(calls.some(x=>x.sql==='CREATE DATABASE "manta_shop"'));
 assert.ok(calls.some(x=>x.constructor?.database==='manta_shop'));
 assert.equal(calls.filter(x=>x.end).length,2);
 const url=new URL(result.databaseUrl);assert.equal(url.port,'5438');assert.equal(url.pathname,'/manta_shop');
});
test('external database is checked and reused without create or reset',async()=>{
 const {Client,calls}=clientFactory();
 const result=await prepareDatabase({dbName:'ignored',dbUrl:'postgres://owner:secret@remote/dedicated',Client});
 assert.equal(result.created,false);assert.equal(result.databaseName,'dedicated');
 assert.equal(calls.filter(x=>x.sql).length,0);assert.equal(calls.filter(x=>x.end).length,1);
});
test('existing local database requires explicit external selection, never silently adopts it',async()=>{
 const {Client,calls}=clientFactory({existing:true});
 await assert.rejects(prepareDatabase({dbName:'manta_existing',Client}),/already exists/);
 assert.ok(!calls.some(x=>x.sql?.startsWith('CREATE')));assert.equal(calls.filter(x=>x.end).length,1);
});
test('connection or creation errors do not reveal backend errors or credentials',async()=>{
 for(const opts of [{failConnect:true},{failCreate:true}]){
  const {Client}=clientFactory(opts);
  await assert.rejects(prepareDatabase({dbName:'manta_shop',Client}),e=>!/sensitive|credential|private/.test(e.message));
 }
});
test('connection formatter encodes reserved credential characters instead of altering the target',()=>{
 const result=formatConnectionString({host:'127.0.0.1',port:5432,user:'merchant',password:'a@b#c',db:'manta-shop'});
 const url=new URL(result);assert.equal(url.hostname,'127.0.0.1');assert.equal(decodeURIComponent(url.password),'a@b#c');assert.equal(url.pathname,'/manta-shop');
});

test('IPv6 PostgreSQL hosts are preserved in generated URLs and invalid hosts cannot silently become localhost',()=>{
 for(const host of ['::1','[2001:db8::10]']){
  const url=new URL(formatConnectionString({host,port:5438,user:'merchant',password:'private',db:'manta_shop'}));
  assert.notEqual(url.hostname,'localhost');assert.equal(url.port,'5438');
 }
 assert.throws(()=>formatConnectionString({host:'invalid/host',port:5432,user:'merchant',db:'manta_shop'}),/host/);
});
