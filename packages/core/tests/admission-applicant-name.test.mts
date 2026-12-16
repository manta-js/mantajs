import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { coreTranslations } from "../src/admin/i18n/core-translations.ts";

declare global { var __admissionApplicantRows: { id: string; payload?: { contact?: { first_name?: string; last_name?: string; email?: string } } }[]; }
const require = createRequire(import.meta.url);
const built = await build({ entryPoints: [fileURLToPath(new URL("../src/admin/routes/b2b/admission-requests/page.tsx", import.meta.url))], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", plugins: [{ name: "applicant-table-boundary", setup(builder) {
  builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-i18next)$/ }, args => ({ path: args.path === "react-i18next" ? import.meta.resolve(args.path) : pathToFileURL(require.resolve(args.path)).href, external: true }));
  builder.onResolve({ filter: /^@medusajs\/(dashboard\/hooks|ui|admin-sdk)$|^react-router-dom$|components\/table$|lib\/api$/ }, args => ({ path: args.path, namespace: "boundary" }));
  builder.onLoad({ filter: /.*/, namespace: "boundary" }, ({ path }) => ({ loader: "js", contents:
    path === "@medusajs/dashboard/hooks" ? `export const PermissionGuard=({children})=>children;`
    : path === "@medusajs/admin-sdk" ? `export const defineRouteConfig=value=>value;`
    : path === "@medusajs/ui" ? `export const createDataTableColumnHelper=()=>({accessor:(key,config)=>({key,...config})});export const StatusBadge=()=>null;export const Skeleton=()=>null;export const clx=(...args)=>args.join(" ");`
    : path === "react-router-dom" ? `export const Link=()=>null;export const useNavigate=()=>()=>{};export const useSearchParams=()=>[new URLSearchParams('status=pending'),()=>{}];`
    : path.endsWith("/api") ? `export const date=value=>String(value);`
    : `import React from 'react';export const RemoteTable=({columns})=>{const applicant=columns.find(column=>column.key==='payload.contact');return React.createElement('table',null,React.createElement('caption',null,typeof applicant.header==='function'?applicant.header():applicant.header),React.createElement('tbody',null,globalThis.__admissionApplicantRows.map(row=>React.createElement('tr',{key:row.id},React.createElement('td',null,applicant.cell({row:{original:row}}))))));};`,
  }));
} }] });
const loaded = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`); stop();
test("Access request Applicant uses full name only, with translated missing-name fallback and no email attribute", async () => {
  const instance = i18next.createInstance();
  await instance.use(initReactI18next).init({ lng: "en", fallbackLng: false, resources: { en: { translation: { b2b: { core: coreTranslations.en } } }, fr: { translation: { b2b: { core: coreTranslations.fr } } } } });
  globalThis.__admissionApplicantRows = [
    { id: "named", payload: { contact: { first_name: " Ada ", last_name: " Lovelace ", email: "secret-named@example.test" } } },
    { id: "legacy", payload: { contact: { first_name: "  ", last_name: "", email: "secret-legacy@example.test" } } },
    { id: "missing", payload: {} },
  ];
  for (const [language, fallback] of [["en", "Unnamed applicant"], ["fr", "Demandeur sans nom"]]) {
    await instance.changeLanguage(language);
    const html = renderToStaticMarkup(React.createElement(loaded.default));
    assert.ok(html.includes("Ada Lovelace"));
    assert.equal(html.split(fallback).length - 1, 2);
    assert.doesNotMatch(html, /secret-|@example|mailto:|title=/i);
  }
});
