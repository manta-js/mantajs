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
declare global { var __invitationMonitoring: { invitations: unknown[]; error?: string; calls: (string | null)[]; guards: string[]; permissionChecks: string[] }; }
const result = await build({
  entryPoints: [fileURLToPath(new URL("../src/admin/routes/b2b/invitations/page.tsx", import.meta.url))],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "resource-boundary", setup(builder) {
    builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }));
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$/ }, () => ({ path: "permissions", namespace: "boundary" }));
    builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "translation", namespace: "boundary" }));
    builder.onResolve({ filter: /^@medusajs\/admin-sdk$/ }, () => ({ path: "config", namespace: "boundary" }));
    builder.onResolve({ filter: /components\/admission-company-picker$/ }, () => ({ path: "picker", namespace: "boundary" }));
    builder.onResolve({ filter: /lib\/api$/ }, () => ({ path: "api", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "permissions" ? "export const PermissionGuard = ({permission,children}) => {globalThis.__invitationMonitoring.guards.push(permission);return children;};export const usePermissions=()=>({hasPermission: permission=>{globalThis.__invitationMonitoring.permissionChecks.push(permission);return true;}});"
      : args.path === "translation" ? "export const getI18n=()=>undefined;export const useTranslation=()=>({t:key=>key});"
      : args.path === "config" ? "export const defineRouteConfig = value => value;"
      : args.path === "picker" ? `import React from ${JSON.stringify(pathToFileURL(require.resolve("react")).href)}; export const AdmissionCompanyPicker = ({id,value}) => React.createElement("input", {id,defaultValue:value});`
      : `export const query = params => { const values = new URLSearchParams(); for (const [key,value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "") values.set(key,String(value)); return values.toString(); }; export const api = async () => ({}); export const date = value => String(value); export const useResource = path => { const f = globalThis.__invitationMonitoring; f.calls.push(path); return { data: path?.includes("admission-settings") ? {admission_settings:{registration_mode:"review",invitations_enabled:true,accept_url:"https://shop.example/accept"}} : path ? {invitations:f.invitations,count:f.invitations.length} : undefined, error:f.error, loading:false, refresh(){} }; };`,
    }));
  } }],
});
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
stop();
function render(invitations: unknown[], url = "/b2b/invitations?company_id=company", error?: string) {
  globalThis.__invitationMonitoring = { invitations, calls: [], error, guards: [], permissionChecks: [] };
  return renderToStaticMarkup(React.createElement(TooltipProvider, { children: React.createElement(MemoryRouter, { initialEntries: [url] }, React.createElement(loaded.default)) }));
}
test("merchant sees team issuers, lifecycle, acceptance and delivery state", () => {
  const html = render([
    { id: "one", email: "invited@example.test", status: "accepted", expires_at: "expiry", accepted_at: "accepted-date", delivery_status: "sent", delivery_attempts: 1, issuer: { type: "company_member", name: "Alex Buyer", email: "alex@example.test" }, last_issuer: { type: "merchant", name: "Renewal Merchant", email: "renewal@example.test" }, token_issued_at: "issued-date", created_at: "created-date" },
    { id: "two", email: "other@example.test", status: "pending", expires_at: "expiry", delivery_status: "failed", delivery_attempts: 2, delivery_error: "notification_provider_failed", issuer: { type: "merchant", name: null, email: "merchant@example.test" } },
    { id: "three", status: "revoked", delivery_status: "not_sent", delivery_attempts: 0, delivery_error: "notifications_disabled", issuer: { type: "unknown", name: null, email: null } },
  ]);
  for (const text of ["Team invitations", "Created by", "Last issued", "Renewal Merchant", "renewal@example.test", "issued-date", "created-date", "Company member", "Alex Buyer", "alex@example.test", "Merchant", "merchant@example.test", "Unknown issuer", "accepted-date", "Accepted", "Revoked", "Pending", "Sent", "Failed", "Not sent", "Email delivery is disabled.", "The email provider could not deliver this invitation.", "Renew invitation"]) assert.ok(html.includes(text), text);
  assert.equal(loaded.config.label, "b2b.core.team_invitations");
  assert.equal(loaded.config.translationNs, "translation");
  assert.deepEqual(loaded.config.permissions, ["b2b_company:read"]);
  assert.equal(coreTranslations.en.team_invitations, "Team invitations");
  assert.equal(coreTranslations.fr.team_invitations, "Invitations d’équipe");
  assert.equal(loaded.config.icon, undefined);
  assert.ok(globalThis.__invitationMonitoring.guards.includes("b2b_company:read"));
  assert.ok(globalThis.__invitationMonitoring.permissionChecks.includes("b2b_company:update"));
  assert.ok(html.includes("<table"));
  assert.ok(html.includes('href="/settings/company-access"'));
  assert.ok(!html.includes("Admission and invitation settings"));
  assert.ok(html.includes("Prepare invitation"));
  assert.ok(globalThis.__invitationMonitoring.calls.includes("/admin/b2b/companies/company/invitations?limit=20&offset=0"));
});
test("company selection, empty list and resource errors remain visible", () => {
  assert.ok(render([]).includes("No invitations yet"));
  assert.ok(render([], "/b2b/invitations", "Cannot load invitations").includes("Cannot load invitations"));
  assert.ok(!globalThis.__invitationMonitoring.calls.some(path => path?.includes("/companies/")));
});

test("invitation selection and pagination restore from the shareable URL", () => {
 render([], `/b2b/invitations?company_id=second-company&table:invitations=${encodeURIComponent(JSON.stringify({pageIndex:2}))}`);
 assert.ok(globalThis.__invitationMonitoring.calls.includes("/admin/b2b/companies/second-company/invitations?limit=20&offset=40"));
 render([], `/b2b/invitations?company_id=second-company&table:invitations=${encodeURIComponent(JSON.stringify({pageIndex:-1}))}`);
 assert.ok(globalThis.__invitationMonitoring.calls.includes("/admin/b2b/companies/second-company/invitations?limit=20&offset=0"));
});
