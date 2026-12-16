import "reflect-metadata";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import test from "node:test";
import express from "express";
import { build, stop } from "esbuild";
import { errorHandler, getHttpResponseFromError } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { Client, FetchError } from "@medusajs/js-sdk";
import { POST as retry } from "../src/api/admin/b2b/invitations/[id]/retry/route";
import { POST as create } from "../src/api/admin/b2b/companies/[company_id]/invitations/route";
import { POST as teamRetry } from "../src/api/store/b2b/companies/[company_id]/invitations/[invitation_id]/retry/route";
import { POST as teamCreate } from "../src/api/store/b2b/companies/[company_id]/invitations/route";
import { invitationConflictResponse } from "../src/lib/invitation-error-response";
import { PENDING_INVITATION_CONFLICT_CODE as code, PENDING_INVITATION_CONFLICT_MESSAGE as message } from "../src/lib/invitation-error-contract";
import importedResources from "../src/admin/i18n/index.ts";
const resources:typeof importedResources=Reflect.get(importedResources,"default")??importedResources;
const i18next=createRequire(import.meta.url)("i18next");
declare global {var __httpInvitationI18n:any;}
const compiled=await build({entryPoints:[fileURLToPath(new URL("../src/admin/lib/invitation-error-message.ts",import.meta.url))],bundle:true,write:false,platform:"node",format:"esm",plugins:[{name:"host-locale",setup(builder){
 builder.onResolve({filter:/^react-i18next$/},()=>({path:"locale",namespace:"boundary"}));
 builder.onLoad({filter:/.*/,namespace:"boundary"},()=>({loader:"js",contents:'export const getI18n=()=>globalThis.__httpInvitationI18n;export const useTranslation=()=>({});'}));
}}]});
const {invitationErrorMessage}=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString("base64")}`);stop();
const nativeGeneric="The request conflicted with another request. You may retry the request with the provided Idempotency-Key.";
test("the installed Medusa error handler replaces a bare domain conflict, explaining the observed HTTP regression",()=>{
 const result=getHttpResponseFromError(new MedusaError(MedusaError.Types.CONFLICT,message));
 assert.equal(result.statusCode,409);assert.equal(result.body.code,"invalid_state_error");assert.equal(result.body.message,nativeGeneric);
});
test("pending invitation identity survives actual route HTTP and the installed SDK; other conflicts stay native",async t=>{
 const locale=i18next.createInstance();await locale.init({lng:"fr",resources,fallbackLng:false});globalThis.__httpInvitationI18n=locale;
 const app=express();app.use(express.json());let domainError:Error=new MedusaError(MedusaError.Types.CONFLICT,message);
 const fail=async()=>{throw domainError;};
 const service={retrieveCompany:async()=>({id:"company",status:"active"}),listBuyers:async()=>[{company_id:"company",customer_id:"buyer",role:"admin",active:true}],listCompanyInvitations:async()=>[{id:"expired",company_id:"company",role:"member"}],changeCompanyInvitation:fail,issueCompanyInvitation:fail,changeCompanyTeamInvitation:fail,issueCompanyTeamInvitation:fail};
 app.use((req:any,_res,next)=>{req.auth_context={actor_type:req.path.startsWith("/store/")?"customer":"user",actor_id:req.path.startsWith("/store/")?"buyer":"merchant"};req.scope={resolve:(key:string)=>key==="b2b_core"?service:key===Modules.CUSTOMER?{retrieveCustomer:async()=>({id:"buyer",email:"buyer@example.test"})}:{info(){},warn(){},error(){},debug(){}}};next();});
 const bind=(path:string,handler:(req:any,res:any)=>Promise<unknown>)=>app.post(path,(req,res,next)=>Promise.resolve(handler(req,res)).catch(next));
 bind("/admin/b2b/invitations/:id/retry",retry);bind("/admin/b2b/companies/:company_id/invitations",create);
 bind("/store/b2b/companies/:company_id/invitations/:invitation_id/retry",teamRetry);bind("/store/b2b/companies/:company_id/invitations",teamCreate);
 app.use(errorHandler());
 const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
 t.after(()=>new Promise<void>((resolve,reject)=>{server.closeAllConnections();server.close(error=>error?reject(error):resolve());}));
 const address=server.address();assert.ok(address&&typeof address!=="string");const baseUrl=`http://127.0.0.1:${address.port}`;
 for(const path of ["/admin/b2b/invitations/expired/retry","/admin/b2b/companies/company/invitations","/store/b2b/companies/company/invitations/expired/retry","/store/b2b/companies/company/invitations"]){
  const response=await fetch(baseUrl+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(path.endsWith("/retry")?{}:{email:"buyer@example.test"})});
  assert.equal(response.status,409,path);assert.deepEqual(await response.json(),{type:"conflict",code:"b2b_pending_invitation_exists",message});assert.equal(response.headers.get("cache-control"),"private, no-store");
 }
 const sdk=new Client({baseUrl,auth:{type:"session"}});
 await assert.rejects(sdk.fetch("/admin/b2b/invitations/expired/retry",{method:"POST",body:{}}),(error:unknown)=>{
  assert.ok(error instanceof FetchError);assert.equal(error.status,409);assert.equal(error.message,message);
  assert.equal(Reflect.get(error,"code"),undefined,"SDK2.23.1 discards extra JSON fields; exact message is the compatibility path");
  assert.equal(invitationErrorMessage(error),"Une invitation en attente est encore valide pour cette entreprise et cet e-mail. Renouvelez ou révoquez l’invitation en attente.");return true;
 });
 domainError=new MedusaError(MedusaError.Types.CONFLICT,"A different conflict");
 const other=await fetch(baseUrl+"/admin/b2b/invitations/expired/retry",{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
 assert.equal(other.status,409);const body=await other.json();assert.equal(body.code,"invalid_state_error");assert.equal(body.message,nativeGeneric);assert.equal(invitationErrorMessage(body),nativeGeneric);
 domainError=new MedusaError(MedusaError.Types.INVALID_DATA,message);
 const invalid=await fetch(baseUrl+"/admin/b2b/invitations/expired/retry",{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
 assert.equal(invalid.status,400);assert.notEqual((await invalid.json()).code,code);
});
test("the response boundary does not promote arbitrary same-text failures to the domain code",()=>{
 const fake=new Error(message);assert.throws(()=>invitationConflictResponse(fake,{} as any),error=>error===fake);
});
