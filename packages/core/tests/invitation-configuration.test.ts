import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { effectiveAdmissionSettings, admissionSettingsWrite } from "../src/lib/invitation-configuration";
import { assertInvitationIssuance } from "../src/lib/admission-policy";
import { settings, admissionSettings, deliverCompanyInvitation } from "../src/lib/admission-api";
const stored={registration_mode:"review" as const,invitations_enabled:true,enabled:false,accept_url:"https://legacy-store.test/business-invitation/"};
test("explicit ENV overrides legacy DB URL and native issuance policy uses the same validated value",()=>{
 const effective=effectiveAdmissionSettings(stored,"https://connected-store.test/business-invitation");assert.equal(effective.accept_url,"https://connected-store.test/business-invitation");assert.equal(effective.accept_url_source,"env");assert.equal(effective.accept_url_readonly,true);assert.doesNotThrow(()=>assertInvitationIssuance(effective));
 assert.equal(effectiveAdmissionSettings(stored,"").accept_url_source,"database");assert.equal(effectiveAdmissionSettings({...stored,accept_url:null},"").accept_url_source,"unset");
 assert.equal(effectiveAdmissionSettings({...stored,accept_url:"invalid inactive legacy URL"},"https://connected-store.test/business-invitation").accept_url_source,"env");
});
test("invalid nonempty ENV fails closed instead of silently using the working legacy URL",()=>{
 for(const value of ["not a URL","ftp://shop.test/accept","https://user:secret@shop.test/accept","https://shop.test/accept?token=forged","https://shop.test/accept#fragment","http://remote.test/business-invitation"])
  assert.throws(()=>effectiveAdmissionSettings(stored,value),/URL|HTTPS/);
 for(const value of ["http://127.0.0.1:8000/business-invitation","http://localhost:8000/business-invitation","https://shop.test/business-invitation"])
  assert.equal(effectiveAdmissionSettings(stored,value).accept_url,value);
});
test("business settings save retains legacy DB URL exactly and never persists effective ENV by roundtrip",()=>{
 const env="https://connected-store.test/business-invitation";
 const next=admissionSettingsWrite(stored,{enabled:true,registration_mode:"immediate"},env);assert.equal(next.accept_url,stored.accept_url);assert.equal(next.enabled,true);
 assert.equal(admissionSettingsWrite(stored,{accept_url:env},env).accept_url,stored.accept_url);
 assert.equal(admissionSettingsWrite({...stored,accept_url:null},{enabled:true},env).accept_url,null);
 assert.equal(admissionSettingsWrite(stored,{accept_url:stored.accept_url},env).accept_url,stored.accept_url);
 assert.throws(()=>admissionSettingsWrite(stored,{accept_url:"https://override.test/accept"},env),/managed by MANTA/);
 const empty=effectiveAdmissionSettings({...stored,accept_url:null,enabled:true},"");assert.equal(empty.accept_url,null);assert.throws(()=>assertInvitationIssuance(empty),/paused/);
});
test("native Admin read and delivery resolve ENV without DB mutation or a manual signing key",async t=>{
 const previous=process.env.MANTA_INVITATION_ACCEPT_URL;process.env.MANTA_INVITATION_ACCEPT_URL="https://connected-store.test/business-invitation";t.after(()=>{if(previous===undefined)delete process.env.MANTA_INVITATION_ACCEPT_URL;else process.env.MANTA_INVITATION_ACCEPT_URL=previous;});
 let saved:any;const row={...stored,accept_url:null};let deliveredHash:string|undefined;
 const req:any={auth_context:{actor_type:"user",actor_id:"merchant"},method:"POST",body:{enabled:false,invitations_enabled:true},scope:{resolve:()=>({listAdmissionSettings:async()=>[row],saveAdmissionSettings:async(input:any)=>{saved=input;},recordInvitationDeliveryAtomic:async(_id:string,hash:string,delivery:any)=>{deliveredHash=hash;return{applied:true,invitation:{id:"inv",company_id:"company",email:"owned@example.test",expires_at:new Date(Date.now()+3600000),status:"pending",...delivery}};}})}};
 const config=await settings(req);assert.equal(config.accept_url_source,"env");assert.equal(config.accept_url_readonly,true);assert.equal(row.accept_url,null);
 let result:any;await admissionSettings(req,{setHeader(){},json:(data:any)=>{result=data;}}as any);assert.ok(saved);assert.ok(!("accept_url"in saved));assert.equal(result.admission_settings.accept_url_source,"env");
 const issued=await deliverCompanyInvitation(req,{invitation:{id:"inv",company_id:"company",email:"owned@example.test"},token:"opaque-native-token"});assert.equal(new URL(issued.invitation_url!).pathname,"/business-invitation");assert.equal(new URL(issued.invitation_url!).searchParams.get("token"),"opaque-native-token");assert.ok(deliveredHash);assert.equal(issued.invitation.delivery_status,"not_sent");assert.equal(row.accept_url,null);
});
