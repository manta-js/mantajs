import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { adaptCoreDraftIdentity } from "../build/generation/adapt-core-draft-identity.mts";
import { adaptCoreDraftCustomerActions } from "../build/generation/adapt-core-draft-customer-actions.mts";
const require = createRequire(import.meta.url);
const core = fileURLToPath(new URL("../src/admin/commerce/", import.meta.url));
const native = await readFile(path.join(core, "draft-source.mjs"), "utf8");
const adapted = adaptCoreDraftIdentity(adaptCoreDraftCustomerActions(native), core);
const start = adapted.indexOf("// src/admin/components/draft-orders/customer-section.tsx");
const end = adapted.indexOf("// src/admin/components/draft-orders/general-section.tsx", start);
assert.ok(start >= 0 && end > start);
declare global { var __draftIdentityPermissions: string[]; }
const built = await build({
 stdin: { contents: `import {jsx,jsxs} from "react/jsx-runtime";import {Container,Heading,Text,Copy,Avatar} from "@medusajs/ui";import {Link} from "react-router-dom";import {PermissionGuard,usePermissions} from "@medusajs/dashboard/hooks";import {useTranslation as useCoreDraftCompanyTranslation} from "react-i18next";import {OrderCompanyIdentity as CoreDraftCompanyIdentity} from ${JSON.stringify(path.join(core,"order-company-identity.tsx"))};const EDIT_DRAFT_ORDER_PERMISSIONS=["order:update"];const FlyingBox="FlyingBox",Envelope="Envelope";const ActionMenu=()=>null;const isSameAddress=()=>true;const getFormattedAddress=address=>[address.address_1];${adapted.slice(start,end)};export {CustomerSection};`, loader: "tsx", resolveDir: core },
 bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", plugins: [{ name: "native-draft-role-boundary", setup(builder) {
  builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
  builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$/ }, () => ({ path: "permissions", namespace: "boundary" }));
  builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "translations", namespace: "boundary" }));
  builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
   args.path === "permissions" ? "export const usePermissions=()=>({hasPermission:p=>globalThis.__draftIdentityPermissions.includes(p),hasAllPermissions:ps=>ps.every(p=>globalThis.__draftIdentityPermissions.includes(p))});export const PermissionGuard=({permission,permissions,requireAll,children})=>{const checks=(permissions||[permission]).map(p=>globalThis.__draftIdentityPermissions.includes(p));return (requireAll?checks.every(Boolean):checks.some(Boolean))?children:null};"
   : "export const useTranslation=()=>({t:key=>({'fields.company':'Company','fields.name':'Name','b2b.orders.contact':'Contact'}[key]||key)});",
  }));
 } }],
});
const { CustomerSection } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
stop();
const { TooltipProvider } = require("@medusajs/ui");
const order = { id: "draft_A", email: "alex@example.test", company: { id: "company_A", name: "Atelier Rivage" }, customer: { id: "buyer_A", first_name: "Alex", last_name: "Buyer", email: "alex@example.test" }, shipping_address: { address_1: "Private shipping street" } };
function render(permissions: string[]) {
 globalThis.__draftIdentityPermissions = permissions;
 return renderToStaticMarkup(React.createElement(MemoryRouter, {}, React.createElement(TooltipProvider, { children: React.createElement(CustomerSection, { order }) })));
}
test("Core Draft identity uses the same primary Company and secondary linked Contact as B2B Orders", () => {
 const html = render(["order:read","b2b_company:read","customer:read","customer_address:read"]);
 assert.match(html, /<h2[^>]*>Company<\/h2>/);
 assert.ok(html.indexOf("Atelier Rivage") < html.indexOf("Alex Buyer"));
 assert.ok(html.includes('href="/b2b/companies/company_A"'));
 assert.ok(html.includes('href="/b2b/buyers/buyer_A"'));
 assert.ok(html.includes("Private shipping street"));
 assert.ok(!html.includes(">Customer</"));
});
test("Core Draft keeps Company readable without granting Company links or private Contact/address data", () => {
 const html = render(["order:read"]);
 assert.ok(html.includes("Atelier Rivage"));
 assert.ok(!html.includes('href="/b2b/companies/'));
 assert.ok(!html.includes("Alex Buyer"));
 assert.ok(!html.includes("alex@example.test"));
 assert.ok(!html.includes("Private shipping street"));
 for (const permission of ["customer:read","customer_address:read"])
  assert.ok(!render(["order:read",permission]).includes("Private shipping street"));
});
