import assert from "node:assert/strict";
import test from "node:test";
import {getQuoteSettings, quoteSettings} from "../../src/negotiation/lib/quote-settings.ts";

const response = {setHeader(){},json:(data:any)=>data} as any;
const defaults={merchant_initiated:true,customer_initiated:false,assistance:false,merchant_cart:false,changes:false};
test("uses installation defaults then persists all five choices in the store row",async()=>{
  const rows=new Map<string,any>();
  const scope:any={resolve:()=>({
    listQuoteSettings:async({id}:any)=>rows.has(id)?[rows.get(id)]:[],
    execute:async (_:string,fn:()=>Promise<void>)=>fn(),
    createQuoteSettings:async(row:any)=>rows.set(row.id,row),
    updateQuoteSettings:async(row:any)=>rows.set(row.id,row),
  })};
  rows.set("default",{id:"default",merchant_initiated:false});
  assert.deepEqual(await getQuoteSettings(scope),defaults);
  const values={...defaults,merchant_initiated:false,customer_initiated:true,merchant_cart:true,changes:true};
  const save=(body:any)=>quoteSettings({method:"POST",scope,body} as any,response);
  await save(values);
  assert.deepEqual(await getQuoteSettings(scope),values);
  for(const body of [{}, {...values,id:"default"},{...values,messages:"yes"}])
    await assert.rejects(save(body),/five Sales Proposals settings/);
  assert.deepEqual(await getQuoteSettings(scope),values);
  await save(defaults);
  assert.equal(rows.size,2);
  assert.deepEqual(await getQuoteSettings(scope),defaults);
});
test("a failed settings read does not silently re-enable disabled features",async()=>{
  const scope:any={resolve:()=>({listQuoteSettings:async()=>{throw Error("unavailable")}})};
  await assert.rejects(getQuoteSettings(scope),/unavailable/);
});
