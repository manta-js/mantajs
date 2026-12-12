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

test("current Company membership role controls placement, never a caller role field",async()=>{await assert.rejects(validatePurchase(scope("employee"),{...input,role:"admin"}),/requires approval/);await validatePurchase(scope(undefined),input);});
test("Employee may prepare but cannot complete or create an Order without a provider",async()=>{await validatePurchase(scope("employee"),{...input,operation:"cart.items.update"});for(const operation of ["cart.complete","order.create"])await assert.rejects(validatePurchase(scope("employee"),{...input,operation}),/requires approval/);});
test("inactive membership still refuses even if a provider is present",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeEmployeePlacement:async()=>true});await assert.rejects(validatePurchase(scope("employee",r,false),input),/membership/);});
test("explicit approval does not bypass other extension purchase refusals",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeEmployeePlacement:async()=>true}).register({id:"rules",validatePurchase:async()=>{throw Error("quantity invalid");}});await assert.rejects(validatePurchase(scope("employee",r),input),/quantity invalid/);});
test("false or missing approval refuses Employee, true grants only this validated call",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeEmployeePlacement:async()=>false});await assert.rejects(validatePurchase(scope("employee",r),input),/requires approval/);const allowed=new B2BExtensionRegistry().register({id:"approvals",authorizeEmployeePlacement:async value=>{assert.equal(Object.isFrozen(value),true);assert.equal(value.company_id,"company_a");return true;}});await validatePurchase(scope("employee",allowed),input);});
test("Admin is not forced through Employee budget authorization",async()=>{const r=new B2BExtensionRegistry().register({id:"approvals",authorizeEmployeePlacement:async()=>{throw Error("must not run");}});await validatePurchase(scope("admin",r),input);});
