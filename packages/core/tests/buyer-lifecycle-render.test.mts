import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { buyerTranslations } from "../src/admin/i18n/buyer-translations.ts";
import { adaptCoreBuyers } from "../build/generation/adapt-core-buyers.mts";
const require = createRequire(import.meta.url);
const source = fileURLToPath(new URL("../../dashboard/src/routes/customers/customer-detail/components/customer-general-section/customer-general-section.tsx", import.meta.url));
const core = fileURLToPath(new URL("../src/admin/commerce", import.meta.url));
const react = pathToFileURL(require.resolve("react")).href;
const result = await build({ stdin: { contents: `export {CustomerGeneralSection} from ${JSON.stringify(source)};export {BuyerLifecycleStatus} from ${JSON.stringify(path.join(core,"../components/buyer-lifecycle.tsx"))};`, resolveDir:core, loader:"tsx" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", plugins: [{ name: "Buyer-general", setup(builder) {
  builder.onLoad({ filter: /customer-general-section\.tsx$/ }, async args => ({ contents: adaptCoreBuyers(args.path, await readFile(args.path, "utf8"), core), loader: "tsx", resolveDir: path.dirname(args.path) }));
  builder.onResolve({ filter: /buyer-invite\.tsx$/ }, () => ({ path: "invite", namespace: "boundary" }));
  builder.onResolve({ filter: /(?:common\/action-menu|hooks\/api\/customers|hooks\/use-resource-permissions|providers\/commerce-space-provider)$/ }, () => ({ path: "native-context", namespace: "boundary" }));
  builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "i18n", namespace: "boundary" }));
  builder.onResolve({ filter: /^[^./]/ }, args => ({ path: args.path.startsWith("node:") ? args.path : pathToFileURL(require.resolve(args.path)).href, external: true }));
  builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
    args.path === "i18n" ? `const labels=${JSON.stringify(buyerTranslations.en)};export const useTranslation=()=>({t:key=>labels[key.replace(/^b2b\\.buyers\\./,"")]||key});`
    : args.path === "invite" ? `import React from ${JSON.stringify(react)};export const BuyerInviteAction=()=>React.createElement("button",null,"Invite");`
    : 'export const ActionMenu=()=>null;export const useDeleteCustomer=()=>({mutateAsync:async()=>{}});export const useCustomerPermissions=()=>({canUpdate:false,canDelete:false});export const useCommerceSpace=()=>({space:"b2b"});export const useSpacePath=()=>path=>path;' }));
} }] });
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`); stop();
const render = (customer: Record<string, unknown>) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(loaded.CustomerGeneralSection, { customer })));
test("native Buyer detail renders full name H1, email and phone with honest account lifecycle", () => {
  for (const [status, label] of [["not_invited", "Not invited"], ["invited", "Invited"], ["expired", "Expired"], ["revoked", "Revoked"], ["invitation_accepted", "Invitation accepted"]]) {
    const html = render({ id: "gabriel", first_name: "Gabriel", last_name: "Martin", email: "gabriel@example.test", phone: "+33 123", has_account: false, b2b_lifecycle: status });
    assert.match(html, /<h1[^>]*>Gabriel Martin<\/h1>/);
    assert.equal(html.split("Gabriel Martin").length - 1, 1);
    assert.ok(html.includes("gabriel@example.test")); assert.ok(html.includes("+33 123"));
    assert.ok(html.includes(label)); assert.doesNotMatch(html, /Guest|Registered|Account created/);
  }
  assert.ok(render({ id: "native", email: "native@example.test", has_account: true, b2b_lifecycle: "invited" }).includes("Account created"));
});

test("Company team lifecycle uses that Company's real invitation status without claiming account creation",()=>{
 for(const [invitationStatus,label] of [["pending","Invited"],["accepted","Invitation accepted"],["revoked","Revoked"],["expired","Expired"],[undefined,"Not invited"]]){
  const html=renderToStaticMarkup(React.createElement(loaded.BuyerLifecycleStatus,{customer:{has_account:false},invitationStatus}));
  assert.ok(html.includes(label!));assert.doesNotMatch(html,/Guest|Registered|Account created/);
 }
});
