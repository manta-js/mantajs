import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {createRequire} from "node:module";
import path from "node:path";
import {ContainerRegistrationKeys,Modules} from "@medusajs/framework/utils";
/** Run on the combined revoke + no-Guest-link candidate, in a fresh owned DB. */
export default async function({container}:any){
 assert.match(readFileSync('/proc/self/cgroup','utf8'),/factory-jobs.slice/);assert.equal(process.env.MANTA_ADMISSION_TEST,'1');
 const db=container.resolve(ContainerRegistrationKeys.PG_CONNECTION);assert.equal((await db.raw('select current_database() as name')).rows[0].name,'medusa_admission_test');
 const svc=container.resolve('b2b_core'),customers=container.resolve(Modules.CUSTOMER),auth=container.resolve(Modules.AUTH);const key=randomUUID(),actor={actor:{type:'user',id:'native-review-merchant'},origin:'admin'};
 await svc.saveAdmissionSettings({invitations_enabled:true,enabled:false});
 const company=await svc.createCompanyWithBilling({name:`Revoke ${key}`,slug:`revoke-${key}`,currency_code:'eur'}),other=await svc.createCompanyWithBilling({name:`Other ${key}`,slug:`other-revoke-${key}`,currency_code:'eur'});
 const [guest]=await customers.createCustomers([{email:`revoke-${key}@example.test`,first_name:'Historical',last_name:'Guest',metadata:{historical_reference:'kept'}}]);
 await svc.grantBuyer(company.id,guest.id,actor);
 const history=await svc.issueCompanyInvitation(company.id,guest.email,actor.actor.id,72);await svc.acceptCompanyInvitation(history.token,guest);
 const old=await svc.issueCompanyInvitation(company.id,guest.email,actor.actor.id,72),outside=await svc.issueCompanyInvitation(other.id,guest.email,actor.actor.id,72),different=await svc.issueCompanyInvitation(company.id,`different-${key}@example.test`,actor.actor.id,72);
 await svc.revokeBuyer(company.id,guest.id,actor);
 const oldRow=await svc.retrieveCompanyInvitation(old.invitation.id);assert.equal(oldRow.status,'revoked');assert.equal(oldRow.revoked_by,actor.actor.id);assert.equal(oldRow.revoked_by_type,'user');
 assert.equal((await svc.retrieveCompanyInvitation(history.invitation.id)).status,'accepted');assert.equal((await svc.retrieveCompanyInvitation(outside.invitation.id)).status,'pending');assert.equal((await svc.retrieveCompanyInvitation(different.invitation.id)).status,'pending');
 const [revoked]=await svc.listBuyers({company_id:company.id,customer_id:guest.id});assert.equal(revoked.active,false);assert.equal(new Date(oldRow.revoked_at).getTime(),new Date(revoked.revoked_at).getTime());
 const identity=await auth.createAuthIdentities({provider_identities:[{provider:'emailpass',entity_id:guest.email}]});
 const require=createRequire(path.join(process.cwd(),'package.json'));const {claimCompanyInvitationWorkflow}=require('@mantajs/core/workflows/claim-company-invitation');
 const command=(token:string)=>({token_hash:createHash('sha256').update(token).digest('hex'),auth_identity_id:identity.id,auth_provider:'emailpass'});
 await assert.rejects(claimCompanyInvitationWorkflow(container).run({input:command(old.token)}));assert.equal((await customers.listCustomers({email:guest.email})).length,1);
 const fresh=await svc.issueCompanyInvitation(company.id,guest.email,actor.actor.id,72);
 await svc.revokeBuyer(company.id,guest.id,actor);assert.equal((await svc.retrieveCompanyInvitation(fresh.invitation.id)).status,'pending');assert.equal(new Date((await svc.listBuyers({company_id:company.id,customer_id:guest.id}))[0].revoked_at).getTime(),new Date(revoked.revoked_at).getTime());
 const {result}=await claimCompanyInvitationWorkflow(container).run({input:command(fresh.token)});assert.notEqual(result.customer.id,guest.id);
 const canonical=await customers.retrieveCustomer(result.customer.id);assert.equal(canonical.has_account,true);assert.equal((await svc.listBuyers({company_id:company.id,customer_id:canonical.id})).length,0);
 const original=await customers.retrieveCustomer(guest.id);assert.equal(original.has_account,false);assert.equal(original.first_name,'Historical');assert.equal(original.metadata.historical_reference,'kept');
 await svc.acceptCompanyInvitation(fresh.token,canonical);assert.equal((await svc.listBuyers({company_id:company.id,customer_id:canonical.id}))[0].active,true);assert.equal((await svc.listBuyers({company_id:company.id,customer_id:guest.id}))[0].active,false);
 await svc.grantBuyer(company.id,guest.id,actor);const next=await svc.issueCompanyInvitation(company.id,guest.email,actor.actor.id,72);await svc.revokeBuyer(company.id,guest.id,actor);assert.equal((await svc.retrieveCompanyInvitation(next.invitation.id)).status,'revoked');assert.equal((await svc.retrieveCompanyInvitation(fresh.invitation.id)).status,'accepted');assert.equal((await svc.retrieveCompanyInvitation(outside.invitation.id)).status,'pending');
 const receipt={status:'passed',checks:['company_and_recipient_scoped_credentials_revoked','accepted_history_preserved','old_secret_refused_before_claim','repeat_delete_keeps_fresh_invitation_and_cutoff','fresh_invitation_creates_distinct_native_account','no_access_before_explicit_accept','historical_guest_unchanged','regrant_revoke_cancels_current_pending_only']};
 if(process.env.REVOKE_CREDENTIALS_RECEIPT)writeFileSync(process.env.REVOKE_CREDENTIALS_RECEIPT,JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
}
