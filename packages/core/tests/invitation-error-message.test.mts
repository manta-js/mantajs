import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import importedResources from "../src/admin/i18n/index.ts";
const resources:typeof importedResources=Reflect.get(importedResources,"default")??importedResources;
const i18next=createRequire(import.meta.url)("i18next");
declare global {var __invitationErrorLocale:any;}
const result=await build({entryPoints:[fileURLToPath(new URL("../src/admin/lib/invitation-error-message.ts",import.meta.url))],bundle:true,write:false,platform:"node",format:"esm",plugins:[{name:"host-i18n",setup(builder){
 builder.onResolve({filter:/^react-i18next$/},()=>({path:"i18n",namespace:"boundary"}));
 builder.onLoad({filter:/.*/,namespace:"boundary"},()=>({loader:"js",contents:'export const getI18n=()=>globalThis.__invitationErrorLocale;export const useTranslation=()=>({});'}));
}}]});
const {invitationErrorMessage}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);stop();
const known="A pending invitation already exists; retry or revoke it";
for(const lng of ["en","fr"] as const)test(`${lng}: only the actual pending-invitation conflict gains translated guidance`,async()=>{
 const instance=i18next.createInstance();await instance.init({lng,resources,fallbackLng:false});globalThis.__invitationErrorLocale=instance;
 const error=Object.assign(new Error(known),{status:409});
 assert.equal(invitationErrorMessage(error),lng==="en"
  ?"A pending invitation is still valid for this company and email. Renew or revoke the pending invitation."
  :"Une invitation en attente est encore valide pour cette entreprise et cet e-mail. Renouvelez ou révoquez l’invitation en attente.");
 assert.equal(invitationErrorMessage({ code: "b2b_pending_invitation_exists", message: "Transport fallback" }), invitationErrorMessage(error));
 for(const message of ["Another resource conflicts",`${known}!`,"Invitation expired","Provider unavailable",""]){
  const other=Object.assign(new Error(message),{status:409});assert.equal(invitationErrorMessage(other),message);
 }
});
test("Team actions and Company invitation entry share the tested creation mapper",async()=>{
 const team=await readFile(new URL("../src/admin/routes/b2b/invitations/page.tsx",import.meta.url),"utf8");
 const company=await readFile(new URL("../src/admin/routes/b2b/[id]/page.tsx",import.meta.url),"utf8");
 const creation=await readFile(new URL("../src/admin/routes/b2b/invitations/components/invite-form.tsx",import.meta.url),"utf8");
 assert.match(team,/toast\.error\(invitationErrorMessage\(error\)\)/);
 assert.match(creation,/setFailure\(invitationErrorMessage\(error\)\)/);
 assert.match(company, /<CompanyInvitations companyId=\{company.id\}/);
 const companyInvitations = await readFile(new URL("../src/admin/components/company-invitations.tsx", import.meta.url), "utf8");
 assert.match(companyInvitations, /<BuyerInviteAction companyId=\{companyId\}/);
 const inviteAction = await readFile(new URL("../src/admin/components/buyer-invite.tsx", import.meta.url), "utf8");
 assert.match(inviteAction, /return <InviteForm context=\{context\}/);
});
