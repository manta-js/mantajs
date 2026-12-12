import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
declare global { var __buyerCreateRole: { permissions: string[]; mounts: number }; }
const require = createRequire(import.meta.url);
const result = await build({
  entryPoints: [fileURLToPath(new URL("../src/admin/routes/b2b/companies/[id]/buyers/create/page.tsx", import.meta.url))], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "host-role-and-screen-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$/ }, () => ({ path: "role", namespace: "boundary" }));
    builder.onResolve({ filter: /commerce\/screen$/ }, () => ({ path: "screen", namespace: "boundary" }));
    builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "translation", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "role" ? "export const PermissionGuard=({permissions,requireAll,children})=>{if(requireAll!==true)throw Error('Must require every permission');return permissions.every(permission=>globalThis.__buyerCreateRole.permissions.includes(permission))?children:null;};"
      : args.path === "screen" ? "export const commerceScreen=name=>{if(name!=='companyBuyerCreate')throw Error('Wrong screen');return {handle:{},Page:()=>{globalThis.__buyerCreateRole.mounts++;return 'Buyer form';}}};"
      : "export const getI18n=()=>({t:key=>key==='b2b.core.create_buyer'?'Créer un acheteur':key});export const useTranslation=()=>({});",
    }));
  } }],
});
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
stop();
const required = ["b2b_company:read", "b2b_company:update", "customer:read", "customer:create"];
test("Buyer create requires the exact Company and Customer permissions before the screen mounts", () => {
  assert.deepEqual(loaded.handle.permissions, required);
  assert.equal(loaded.handle.requireAll, true);
  for (const omitted of required) {
    globalThis.__buyerCreateRole = { permissions: required.filter(permission => permission !== omitted), mounts: 0 };
    assert.equal(renderToStaticMarkup(React.createElement(loaded.default)), "");
    assert.equal(globalThis.__buyerCreateRole.mounts, 0, omitted);
  }
  globalThis.__buyerCreateRole = { permissions: required, mounts: 0 };
  assert.ok(renderToStaticMarkup(React.createElement(loaded.default)).includes("Buyer form"));
  assert.equal(globalThis.__buyerCreateRole.mounts, 1);
  assert.equal(loaded.handle.breadcrumb(), "Créer un acheteur");
});
