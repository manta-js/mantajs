import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { MedusaModuleType, Modules } from "@medusajs/framework/utils";
import { container, SubscriberLoader } from "@medusajs/framework";
import { asValue } from "@medusajs/framework/awilix";
import LocalEventBus from "@medusajs/event-bus-local/dist/services/event-bus-local";
import B2BCoreService from "../src/modules/b2b-core/service";
import { grantCompanyBuyerWorkflow } from "../src/workflows/company-buyer";
import subscriber, {config} from "../src/subscribers/company-buyer-granted";

test("privileged grant workflow, decorated module and local bus carry the actual Admin grant envelope into notice delivery",async()=>{
 const subscriberId = config.context?.subscriberId;assert.ok(subscriberId);
 const warnings:string[]=[],notifications:any[]=[],events:any[]=[],buyers:any[]=[];
 const logger={warn:(message:string)=>warnings.push(message),error:()=>{},info:()=>{},debug:()=>{}};
 const bus=new LocalEventBus({logger} as any,{}, {worker_mode:"shared"}as any);
 const customer={id:"customer",email:"owned@example.test",has_account:true};
 container.register({logger:asValue(logger),[Modules.EVENT_BUS]:asValue(bus),[Modules.CUSTOMER]:asValue({retrieveCustomer:async()=>customer,listCustomers:async()=>[customer]}),[Modules.LOCKING]:asValue({acquire:async()=>{},release:async()=>{},execute:async(_key:string,work:()=>Promise<any>)=>work()}),[Modules.NOTIFICATION]:asValue({createNotifications:async(input:any)=>{notifications.push(input);throw Error("No native email provider configured");}})});
 const previousModuleType=(B2BCoreService as any).__type;(B2BCoreService as any).__type=MedusaModuleType;
 const core=new B2BCoreService({event_bus:bus,baseRepository:{getFreshManager:()=>({}),serialize:async(value:any)=>value,transaction:async(work:any)=>work({execute:async()=>[]})},b2bCompanyService:{list:async()=>[{id:"company",name:"Company"}]},b2bBuyerService:{list:async(filter:any)=>buyers.filter(b=>Object.entries(filter).every(([key,value])=>b[key]===value)),create:async(rows:any[])=>{const row={id:"buyer",...rows[0]};buyers.push(row);return[row];}}}as any, { commerce: { mode: "mixed" } });
 (core as any).retrieveCompany=async()=>({id:"company",name:"Company"});
 (core as any).listAdmissionSettings=async()=>[{enabled:true}];
 (core as any).listBuyers=async(filter:any)=>buyers.filter(b=>Object.entries(filter).every(([key,value])=>b[key]===value));
 container.register({b2b_core:asValue(core)});
 let delivered:Promise<void>|undefined;
 const listener=async(args:any)=>{events.push(args.event);delivered=subscriber(args);await delivered;};
 new SubscriberLoader([],{},container).createSubscriber({fileName:"company-buyer-granted.ts",config,handler:listener as any});
 try{
  const {result}=await grantCompanyBuyerWorkflow(container).run({input:{company_id:"company",customer_id:customer.id,actor_id:"merchant",actor_type:"user",origin:"admin"}});
  assert.equal(result.id,"buyer");
  await new Promise(resolve=>setImmediate(resolve));await delivered;
  assert.equal(events.length,1);assert.equal(events[0].data.actor.type,"user");assert.equal(events[0].data.origin,"admin");
  assert.equal(notifications.length,1);assert.equal(notifications[0].resource_id,"buyer");assert.equal(warnings.length,1);
 }finally{(B2BCoreService as any).__type=previousModuleType;bus.unsubscribe(config.event as string,listener,{subscriberId});}
});
