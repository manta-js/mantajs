import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { B2BExtensionRegistry } from "../src/extensions/registry";
import { validatePurchase } from "../src/lib/extension-runtime";
const input:any={schema_version:1,operation:"cart.complete",commerce_type:"b2b",company_id:"company_a",customer_id:"customer_a",actor:{type:"customer",id:"customer_a"},origin:"store",cart_id:"cart_a",currency_code:"eur",region_id:"region",sales_channel_id:"channel",email:"buyer@example.test",items:[],total:250};
function scope(role:string|undefined,registry=new B2BExtensionRegistry(),active=true) {
 return {
  hasRegistration:()=>true,
  resolve:(name:string)=>{
   assert.equal(name,"b2b_core");
   return {
    extensions:registry,
    listBuyers:async(filters:any)=>{
     assert.deepEqual(filters,{company_id:"company_a",customer_id:"customer_a",active:true});
     return active?[{id:"buyer_a",role}]:[];
    },
   };
  },
 } as any;
}

test("Member can place Cart and Order when no approval policy is installed",async()=>{for(const operation of ["cart.complete","order.create"])await validatePurchase(scope("member"),{...input,operation});});
test("an approval provider error stays a refusal",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeMemberPlacement:async()=>{throw Error("provider offline");}});await assert.rejects(validatePurchase(scope("member",r),input),/provider offline/);});
test("inactive membership still refuses even if a provider is present",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeMemberPlacement:async()=>true});await assert.rejects(validatePurchase(scope("member",r,false),input),/membership/);});
test("explicit approval does not bypass other extension purchase refusals",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeMemberPlacement:async()=>true}).register({id:"rules",validatePurchase:async()=>{throw Error("quantity invalid");}});await assert.rejects(validatePurchase(scope("member",r),input),/quantity invalid/);});
test("false or missing approval refuses Member, true grants only this validated call",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeMemberPlacement:async()=>false});await assert.rejects(validatePurchase(scope("member",r),input),/requires approval/);const allowed=new B2BExtensionRegistry().register({id:"approvals",authorizeMemberPlacement:async value=>{assert.equal(Object.isFrozen(value),true);assert.equal(value.company_id,"company_a");return true;}});await validatePurchase(scope("member",allowed),input);});
test("Admin is not forced through Member budget authorization",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeMemberPlacement:async()=>{throw Error("must not run");}});await validatePurchase(scope("admin",r),input);});
test("an absent role cannot inherit the migration default at checkout", async () => {
  await assert.rejects(validatePurchase(scope(undefined), input), /Company Admin/);
});
