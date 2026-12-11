// Real Core column definitions and native UI column helper; API, permissions,
// translation subscription and RemoteTable mounting are explicit boundaries.
// This is not a browser sizing or backend filtering receipt.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { coreTranslations } from "../src/admin/i18n/core-translations.ts";

type Column = { id?: string; accessorKey?: string; header?: unknown; enableSorting?: boolean; meta?: { ___sortMetaData?: { sortLabel?: string; sortAscLabel?: string; sortDescLabel?: string } } };
type Table = { path?: string; columns: Column[]; orderBy?: { key: string; label: string }[] };
declare global { var __coreTablePolish: { locale: "en" | "fr"; tables: Table[]; subscriptions: number; t: (key: string, values: Record<string, unknown>) => string }; }
const require = createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui") as typeof import("@medusajs/ui");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exports = {
  Companies: "routes/b2b/page.tsx",
  Groups: "routes/b2b/company-groups/page.tsx",
  Reservations: "routes/b2b/reservations/page.tsx",
  Invitations: "routes/b2b/invitations/page.tsx",
};
const entries = Object.entries(exports).map(([name, file]) => `export {default as ${name}} from ${JSON.stringify(path.join(root, "src/admin", file))};`).join("\n")
  + `\nexport {CompanyGroupsSection} from ${JSON.stringify(path.join(root, "src/admin/components/company-groups-section.tsx"))};`
  + `\nexport {InvitationActorCell,InvitationRecipientCell} from ${JSON.stringify(path.join(root, "src/admin/components/invitation-cells.tsx"))};`;
const result = await build({
  stdin: { contents: entries, resolveDir: root, loader: "tsx" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "host-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui|@medusajs\/icons)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$/ }, () => ({ path: "permissions", namespace: "boundary" }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/lib$/ }, () => ({ path: "host-lib", namespace: "boundary" }));
    builder.onResolve({ filter: /^@medusajs\/admin-sdk$/ }, () => ({ path: "config", namespace: "boundary" }));
    builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "translation", namespace: "boundary" }));
    builder.onResolve({ filter: /(?:components\/table|^\.\/table)$/ }, () => ({ path: "table", namespace: "boundary" }));
    builder.onResolve({ filter: /components\/(?:company-group-editor|admission-company-picker)$/ }, () => ({ path: "forms", namespace: "boundary" }));
    // Only the Invitation table adapter is evaluated. Its native table/hook
    // leaves are capture boundaries for labels, never the whole screens bridge.
    builder.onResolve({ filter: /commerce\/screens$/ }, () => ({ path: path.join(root, "src/admin/commerce/invitation-table-native.tsx.source") }));
    builder.onLoad({ filter: /invitation-table-native\.tsx\.source$/ }, async args => ({ contents: await readFile(args.path, "utf8"), loader: "tsx", resolveDir: path.dirname(args.path) }));
    builder.onResolve({ filter: /^@manta\/native-data-table$/ }, () => ({ path: "native-table", namespace: "boundary" }));
    builder.onResolve({ filter: /^@manta\/native-use-data-table$/ }, () => ({ path: "native-table-hook", namespace: "boundary" }));
    builder.onResolve({ filter: /components\/buyer-invite$/ }, () => ({ path: "invite-action", namespace: "boundary" }));
    builder.onResolve({ filter: /lib\/api$/ }, () => ({ path: "api", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "permissions" ? "export const PermissionGuard=({children})=>children;export const usePermissions=()=>({hasPermission:()=>true});"
      : args.path === "host-lib" ? "export const getFormattedCountry=value=>value;"
      : args.path === "config" ? "export const defineRouteConfig=value=>value;"
      : args.path === "translation" ? "export const getI18n=()=>({language:globalThis.__coreTablePolish.locale,t:globalThis.__coreTablePolish.t});export const useTranslation=()=>{globalThis.__coreTablePolish.subscriptions++;return {t:globalThis.__coreTablePolish.t};};"
      : args.path === "table" ? "export const ErrorState=()=>null;export const RemoteTable=props=>{globalThis.__coreTablePolish.tables.push(props);return null;};"
      : args.path === "native-table" ? "export const _DataTable=props=>{globalThis.__coreTablePolish.tables.push(props);return null;};"
      : args.path === "native-table-hook" ? "export const useDataTable=()=>({table:{}});"
      : args.path === "invite-action" ? "export const BuyerInviteAction=()=>null;"
      : args.path === "forms" ? "export const CompanyGroupEditor=()=>null;export const AdmissionCompanyPicker=()=>null;"
      : "export const date=value=>new Intl.DateTimeFormat(globalThis.__coreTablePolish.locale,{dateStyle:'medium'}).format(new Date(value));export const query=params=>new URLSearchParams(Object.entries(params).filter(([,v])=>v!==undefined)).toString();export const api=async()=>({});export const useResource=path=>({refresh(){},loading:false,data:path?.includes('admission-settings')?{admission_settings:{invitations_enabled:true,accept_url:'https://example.test/accept'}}:undefined});",
    }));
  } }],
});
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
stop();
function state(locale: "en" | "fr") {
  globalThis.__coreTablePolish = { locale, tables: [], subscriptions: 0, t(key, values = {}) {
    const dictionary = coreTranslations[locale] as Record<string, string>;
    const value = dictionary[key.replace(/^b2b\.core\./, "")] || String(values.defaultValue || key);
    return value.replace(/\{\{(\w+)\}\}/g, (match, name: string) => name in values ? String(values[name]) : match);
  } };
}
function render(component: string, props: Record<string, unknown> = {}) {
  return renderToStaticMarkup(React.createElement(TooltipProvider, { children: React.createElement(MemoryRouter, { initialEntries: ["/b2b/invitations?company_id=company"] }, React.createElement(loaded[component], props)) }));
}
const expected = {
  Companies: { en: ["Company", "Status", "Currency", "Created"], fr: ["Entreprise", "Statut", "Devise", "Créé le"] },
  Groups: { en: ["Company group", "Created"], fr: ["Groupe d’entreprises", "Créé le"] },
  Reservations: { en: ["Quantity", "Created"], fr: ["Quantité", "Créé le"] },
  Invitations: { en: ["Email", "Created"], fr: ["E-mail", "Créé le"] },
  CompanyGroupsSection: { en: ["Name", "Created"], fr: ["Nom", "Créé le"] },
};
for (const [component, labels] of Object.entries(expected)) {
  test(`${component} resolves native sorting labels on every locale render without changing sort IDs`, () => {
    let originalIds: string[] | undefined;
    for (const locale of ["en", "fr", "en"] as const) {
      state(locale); render(component, component === "CompanyGroupsSection" ? { companyId: "company" } : {});
      assert.equal(globalThis.__coreTablePolish.tables.length, 1);
      assert.ok(globalThis.__coreTablePolish.subscriptions > 0, "The owner subscribes to host locale changes");
      const table = globalThis.__coreTablePolish.tables[0];
      const columns = table.columns.filter(column => column.enableSorting);
      const sortLabels = table.orderBy?.map(item => item.label) ?? columns.map(column => column.header);
      // Native UI accepts literal headers (or explicit sortLabel metadata),
      // and otherwise displays the raw column ID. Never invoke React headers.
      assert.deepEqual(sortLabels, labels[locale]);
      const ids = table.orderBy?.map(item => item.key) ?? columns.map(column => String(column.accessorKey || column.id));
      if (originalIds) assert.deepEqual(ids, originalIds); else originalIds = ids;
      if (component === "Companies") {
        const created = columns.find(column => column.accessorKey === "created_at")!;
        assert.equal(created.meta?.___sortMetaData?.sortAscLabel, coreTranslations[locale].oldest_first);
        assert.equal(created.meta?.___sortMetaData?.sortDescLabel, coreTranslations[locale].newest_first);
      }
    }
  });
}
test("invitation actors retain complete names and readable timestamps while emails are reserved for recipients", () => {
  state("fr");
  const name = "A deliberately long merchant contact name to preserve in full";
  const email = "a.deliberately.long.member.address.for.audit.monitoring@example.test";
  const html = render("InvitationActorCell", { actor: { type: "merchant", name, email }, at: "2026-12-11T05:12:07.000Z" });
  assert.ok(html.includes(`title="${name}"`));
  assert.ok(html.includes(name)); assert.ok(!html.includes(email));
  const unnamed = render("InvitationActorCell", { actor: { type: "merchant", name: email, email } });
  assert.ok(unnamed.includes("Marchand")); assert.ok(!unnamed.includes(email));
  assert.ok(html.includes('dateTime="2026-12-11T05:12:07.000Z"') || html.includes('datetime="2026-12-11T05:12:07.000Z"'));
  assert.match(html, /11 déc\. 2026/); assert.ok(html.includes("05:12:07"));
  assert.ok(html.includes("truncate"), "Long visible identity text is clipped, its full text remains accessible");
  const recipient = render("InvitationRecipientCell", { email });
  assert.ok(recipient.includes(`title="${email}"`)); assert.ok(recipient.includes(email)); assert.ok(recipient.includes("truncate"));
});
