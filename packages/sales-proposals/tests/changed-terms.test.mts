import test from "node:test";
import assert from "node:assert/strict";
import { changedTerms } from "../src/admin/shared/lib/changed-terms.ts";

const item = {variant_id:"v1",quantity:2,unit_price:20}
const snapshot = {items:[item,{...item,variant_id:"v2"}],total:80,shipping_address:{city:"Paris"}}
test("a native save, reordered lines, thumbnail changes or a new message do not constitute an offer",()=>{
  assert.equal(changedTerms(snapshot,{...snapshot,version:2,messages:["Hi"],items:[snapshot.items[1],{...item,id:"new",thumbnail:"new.webp"}]}),false)
})
test("changed terms are recognized even if the total is unchanged",()=>{
  for(const delta of [
    {items:[{...item,quantity:4,unit_price:10},snapshot.items[1]]},
    {items:[item]}, {shipping_address:{city:"Nice"}}, {promotions:[{code:"HELLO"}]},
    {shipping_methods:[{name:"Express",amount:0}]}, {tax_total:3}
  ]) assert.equal(changedTerms(snapshot,{...snapshot,...delta}),true)
})
