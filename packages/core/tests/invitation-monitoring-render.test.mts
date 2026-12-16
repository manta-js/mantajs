// React SSR contract; resources and allow-render public permission hooks are
// fixtures. This does not qualify backend RBAC or an integrated merchant UI.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { coreTranslations } from "../src/admin/i18n/core-translations.ts";

const require = createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui") as typeof import("@medusajs/ui");
declare global { var __invitationMonitoring: { invitations: unknown[]; error?: string; calls: (string | null)[]; guards: string[]; permissionChecks: string[]; inviteRefresh?: () => void }; }
const result = await build({
  stdin: { resolveDir: fileURLToPath(new URL(".", import.meta.url)), contents: `export * from ${JSON.stringify(fileURLToPath(new URL("../src/admin/routes/b2b/invitations/page.tsx", import.meta.url)))}; export {default} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/routes/b2b/invitations/page.tsx", import.meta.url)))}; export {CompanyInvitations} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/components/company-invitations.tsx", import.meta.url)))}; export {InvitationAudit} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/routes/b2b/invitations/components/invitation-audit.tsx", import.meta.url)))}; export {BuyerOnboardingReceiptView} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/routes/b2b/invitations/components/onboarding-receipt.tsx", import.meta.url)))}; export {InvitationAvailability, InvitationReceiptView} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/routes/b2b/invitations/components/invitation-ui.tsx", import.meta.url)))}; export {default as CompanyAccess,companyAccessPayload} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/routes/settings/company-access/page.tsx", import.meta.url)))};`, loader: "tsx" },
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  banner: {js: `import {createRequire as createNodeRequire} from "node:module"; const require = createNodeRequire(${JSON.stringify(import.meta.url)});`},
  plugins: [{ name: "resource-boundary", setup(builder) {
    builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }));
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui|@medusajs\/icons)$/ }, args => ({ path: args.kind === "require-call" ? require.resolve(args.path) : pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/components$/ }, () => ({ path: "native-components", namespace: "native-facade" }));
    builder.onLoad({ filter: /.*/, namespace: "native-facade" }, () => ({ loader: "tsx", resolveDir: fileURLToPath(new URL(".", import.meta.url)), contents: `export { KeyboundForm } from ${JSON.stringify(fileURLToPath(new URL("../../dashboard/src/components/utilities/keybound-form/keybound-form.tsx", import.meta.url)))}; export { ActionMenu } from ${JSON.stringify(fileURLToPath(new URL("../../dashboard/src/components/common/action-menu/action-menu.tsx", import.meta.url)))};` }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$/ }, () => ({ path: "permissions", namespace: "boundary" }));
    builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "translation", namespace: "boundary" }));
    builder.onResolve({ filter: /^@medusajs\/admin-sdk$/ }, () => ({ path: "config", namespace: "boundary" }));
    builder.onResolve({ filter: /buyer-invite$/ }, () => ({ path: "invite-action", namespace: "boundary" }));
    builder.onResolve({ filter: /components\/admission-company-picker$/ }, () => ({ path: "picker", namespace: "boundary" }));
    builder.onResolve({filter: /^@manta\/native-(data-table|use-data-table)$/}, args => ({path:fileURLToPath(new URL(args.path.endsWith("use-data-table") ? "../../dashboard/src/hooks/use-data-table.tsx" : "../../dashboard/src/components/table/data-table/data-table.tsx",import.meta.url))}));
    builder.onResolve({ filter: /commerce\/screens$/ }, () => ({ path: "screens", namespace: "screens" }));
    builder.onLoad({filter:/.*/,namespace:"screens"},()=>({contents:`export {NativeInvitationTable} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/commerce/invitation-table-native.tsx.source",import.meta.url)))};export {NativeRemoteTable} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/commerce/native-remote-table.tsx.source",import.meta.url)))};`,loader:"tsx",resolveDir:fileURLToPath(new URL("../src/admin/commerce/",import.meta.url))}));
    builder.onLoad({filter: /(?:invitation-table-native|native-remote-table)\.tsx\.source$/}, async args => ({contents: await (await import("node:fs/promises")).readFile(args.path,"utf8"),loader:"tsx",resolveDir:fileURLToPath(new URL("../src/admin/commerce/",import.meta.url))}));
    builder.onResolve({ filter: /lib\/api$/ }, () => ({ path: "api", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "invite-action" ? "export const BuyerInviteAction=({onRefresh})=>{globalThis.__invitationMonitoring.inviteRefresh=onRefresh;return null;}"
      : args.path === "permissions" ? "export const PermissionGuard = ({permission,children}) => {globalThis.__invitationMonitoring.guards.push(permission);return children;};export const usePermissions=()=>({hasPermission: permission=>{globalThis.__invitationMonitoring.permissionChecks.push(permission);return true;}});"
      : args.path === "translation" ? "export const getI18n=()=>undefined;export const useTranslation=()=>({t:key=>key});"
      : args.path === "config" ? "export const defineRouteConfig = value => value;"
      : args.path === "picker" ? `import React from ${JSON.stringify(pathToFileURL(require.resolve("react")).href)}; export const AdmissionCompanyPicker = ({id,value}) => React.createElement("input", {id,defaultValue:value});`
      : `export const query = params => { const values = new URLSearchParams(); for (const [key,value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "") values.set(key,String(value)); return values.toString(); }; export const api = async () => ({}); export const date = value => String(value); export const useResource = path => { const f = globalThis.__invitationMonitoring; f.calls.push(path); return { data: path?.includes("admission-settings") ? {admission_settings:{registration_mode:"review",invitations_enabled:true,accept_url:"https://shop.example/accept"}} : path ? {invitations:f.invitations,count:f.invitations.length} : undefined, error:f.error, loading:false, refresh(){f.calls.push("invitation-refresh");} }; };`,
    }));
  } }],
});
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
stop();
function render(invitations: unknown[], url = "/b2b/invitations?company_id=company", error?: string) {
  globalThis.__invitationMonitoring = { invitations, calls: [], error, guards: [], permissionChecks: [] };
  return renderToStaticMarkup(React.createElement(TooltipProvider, { children: React.createElement(MemoryRouter, { initialEntries: [url] }, React.createElement(loaded.default)) }));
}
const first = { id: "one", company_id: "company", company: {id:"company",name:"Atelier"}, email: "invited@example.test", status: "accepted", expires_at: "2026-12-20T12:00:00Z", expires_in_hours: 72, accepted_at: "2026-12-18T12:00:00Z", delivery_status: "sent", delivery_attempts: 1, issuer: { type: "company_member", name: "Alex Buyer", email: "alex@example.test" }, last_issuer: { type: "merchant", name: "Renewal Merchant", email: "renewal@example.test" }, token_issued_at: "2026-12-17T12:00:00Z", created_at: "2026-12-16T12:00:00Z" };
test("merchant gets one native global table, six compact columns and an Invite action without an email form", () => {
  const html = render([first], "/b2b/invitations");
  for (const text of ["Invitations", "Email", "Company", "Status", "Sent by", "Email delivery", "Created", "Alex Buyer", "Atelier", "Accepted", "Sent"]) assert.ok(html.includes(text), text);
  assert.equal((html.match(/<table/g)||[]).length,1);
  assert.ok(html.includes('href="/b2b/invitations/create"'));
  assert.ok(html.includes('aria-label="Actions for invited@example.test"'));
  assert.ok(!html.includes('type="email"'));
  assert.ok(!html.includes("Last issued")); assert.ok(!html.includes("72 hours"));
  for(const hidden of ["Company member","alex@example.test","renewal@example.test","Private link to copy","Prepare invitation","Access settings"]) assert.ok(!html.includes(hidden),hidden);
  assert.ok(globalThis.__invitationMonitoring.calls.includes("/admin/b2b/invitations?limit=20&offset=0"));
  assert.equal(loaded.config.label, "b2b.core.invitations"); assert.equal(loaded.config.translationNs, "translation");
  assert.deepEqual(loaded.config.permissions, ["b2b_company:read"]); assert.equal(loaded.config.icon,undefined);
  assert.equal(coreTranslations.fr.invitations,"Invitations");
  assert.ok(globalThis.__invitationMonitoring.guards.includes("b2b_company:read"));
  assert.ok(globalThis.__invitationMonitoring.permissionChecks.includes("b2b_company:update"));
});
test("the details audit retains issuer, latest issuer, expiry, TTL, revoker and delivery issues without actor emails", () => {
  const row = {...first,status:"revoked",revoked_at:"2026-12-19T13:20:00Z",revoker:{type:"merchant",name:null,email:"revoker@example.test"},delivery_status:"failed",delivery_attempts:3,delivery_error:"notification_provider_failed"};
  const html = renderToStaticMarkup(React.createElement(TooltipProvider,{children:React.createElement(MemoryRouter,null,React.createElement(loaded.InvitationAudit,{invitation:row}))}));
  for(const text of ["Created by","Last issued","Revoked by","Renewal Merchant","Alex Buyer","Merchant","72 hours","Attempts","3","The invitation email could not be sent.","2026-12-20T12:00:00.000Z","2026-12-18T12:00:00.000Z"]) assert.ok(html.includes(text),text);
  for(const hidden of ["alex@example.test","renewal@example.test","revoker@example.test","token_hash"]) assert.ok(!html.includes(hidden),hidden);
});
test("Company access shows the integration-owned page read-only and writes only business flags", () => {
  globalThis.__invitationMonitoring = {invitations:[],calls:[],guards:[],permissionChecks:[]};
  const html=renderToStaticMarkup(React.createElement(TooltipProvider,{children:React.createElement(MemoryRouter,null,React.createElement(loaded.CompanyAccess))}));
  for(const text of ["New company accounts","Allow invitations","Send invitations by email"]) assert.ok(html.includes(text),text);
  assert.equal((html.match(/role="switch"/g)||[]).length,2);
  assert.ok(html.includes('type="url"'));assert.ok(html.includes('customer-account-page'));assert.ok(html.includes("Customer account page"));
  for(const hidden of ['invitation-accept-url',"Storefront acceptance URL","Medusa email provider","template"]) assert.ok(!html.includes(hidden),hidden);
  const current={registration_mode:"review",invitations_enabled:true,enabled:false,accept_url:"https://shop.example/accept/"};
  assert.deepEqual(loaded.companyAccessPayload({...current,registration_mode:"immediate",enabled:true}),{registration_mode:"immediate",invitations_enabled:true,enabled:true});
  assert.ok(html.includes('readonly'));
  assert.ok(!("accept_url" in loaded.companyAccessPayload({...current,accept_url:null})));
});
test("company selection, empty list and resource errors remain visible", () => {
  assert.ok(render([], "/b2b/invitations").includes("Invitations sent by merchants or company members will appear here."));
  assert.ok(render([], "/b2b/invitations", "Cannot load invitations").includes("Cannot load invitations"));
  assert.ok(!globalThis.__invitationMonitoring.calls.some(path => path?.includes("/companies/")));
});

test("invitation selection and pagination restore from the shareable URL", () => {
 render([], `/b2b/invitations?company_id=second-company&offset=40`);
 assert.ok(globalThis.__invitationMonitoring.calls.includes("/admin/b2b/invitations?company_id=second-company&limit=20&offset=40"));
 render([], `/b2b/invitations?company_id=second-company&offset=-20`);
 assert.ok(globalThis.__invitationMonitoring.calls.includes("/admin/b2b/invitations?company_id=second-company&limit=20&offset=0"));
});

test("Company invitations reuse the native table with fixed Company and isolated query state",()=>{
 globalThis.__invitationMonitoring={invitations:[first],calls:[],guards:[],permissionChecks:[]};
 let companyRefreshes=0;
 const html=renderToStaticMarkup(React.createElement(TooltipProvider,{children:React.createElement(MemoryRouter,{initialEntries:["/b2b/companies/company?company_invitations_q=alex&company_invitations_status=pending&company_invitations_offset=20"]},React.createElement(loaded.CompanyInvitations,{companyId:"company/A",revision:0,onRefresh:()=>{companyRefreshes++;}}))}));
 assert.ok(html.includes("Invitations"));assert.ok(html.includes("Email delivery"));assert.ok(html.includes("invited@example.test"));
 globalThis.__invitationMonitoring.inviteRefresh?.();assert.equal(companyRefreshes,1);assert.ok(globalThis.__invitationMonitoring.calls.includes("invitation-refresh"));
 const path=globalThis.__invitationMonitoring.calls.find(path=>path?.startsWith("/admin/b2b/invitations?"));assert.ok(path);
 const params=new URLSearchParams(path.split("?")[1]);assert.equal(params.get("company_id"),"company/A");assert.equal(params.get("q"),"alex");assert.equal(params.get("status"),"pending");assert.equal(params.get("offset"),"20");assert.equal(params.get("limit"),"20");
});

test("disabled and unconfigured invitations disclose both prerequisites and the native business-settings handoff",()=>{
 const html=renderToStaticMarkup(React.createElement(MemoryRouter,null,React.createElement(loaded.InvitationAvailability,{settings:{loading:false,error:"",refresh(){},config:{invitations_enabled:false,accept_url:null}}})));
 assert.ok(html.includes('Invitations are turned off. Allow invitations in Company access settings.'));
 assert.ok(html.includes("Invitation links are not configured. Ask your administrator"));
 assert.ok(html.includes('href="/settings/company-access"'));
 assert.ok(!html.includes('type="url"'));assert.ok(!html.includes('example.test'));
});

test("Admin onboarding receipt shows only the pending invitation without claiming access or delivery",()=>{
 const renderReceipt=(receipt:unknown)=>renderToStaticMarkup(React.createElement(TooltipProvider,{children:React.createElement(MemoryRouter,null,React.createElement(loaded.BuyerOnboardingReceiptView,{receipt}))}));
 const invited=renderReceipt({mode:'invited',invitation:{id:'invite',email:'new@example.test',delivery_status:'not_sent'},invitation_url:'https://owned-store.test/account?token=transient',delivery:{status:'not_sent'}});
 assert.ok(invited.includes('Invitation prepared'));assert.ok(invited.includes('new@example.test'));assert.ok(invited.includes('Private link to copy'));assert.ok(!invited.includes('Company access added.'));
});
