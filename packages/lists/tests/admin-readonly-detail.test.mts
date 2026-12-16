import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

function render(scope: "company" | "template" | "personal") {
  const file = new URL("../src/admin/routes/lists/[id]/page.tsx", import.meta.url);
  const nativeRequire = createRequire(file);
  const list = { id: "private_list_id", scope, title: "Atelier replenishment", owner_label: "Atelier Rivage", company_id: "company_private_id", published: false, items: [{ id: "item1", variant_id: "v1", quantity: 3, variant: { id: "v1", title: "Large", sku: "SKU-L", product: { id: "p1", title: "Glove", thumbnail: null } } }] };
  const exports: Record<string, any> = {};
  let editor: any;
  let revalidations = 0;
  const ui = nativeRequire("@medusajs/ui");
  const router = nativeRequire("react-router-dom");
  const Layout: any = ({ sections }: any) => React.createElement("main", {}, sections.main, sections.side);
  Layout.Entry = ({ children }: any) => children;
  vm.runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require(id: string) {
    if (id === "../../../i18n") return { label: (s: string) => s, useListsLocale() {}, paginationTranslations: () => ({}) };
    if (id === "../../../lib/client") return { useResource: () => ({ data: { list }, loading: false, refresh() {} }), api: async () => ({ list }) };
    if (id === "@medusajs/dashboard/hooks") return { PermissionGuard: ({ children }: any) => children, useStorePermissions: () => ({ canUpdate: true }) };
    if (id === "@medusajs/dashboard/components") return { SectionRow: ({title,value}: any) => React.createElement("div", {}, React.createElement("span", {}, title), React.createElement("span", {}, value)), Thumbnail: () => null, LayoutComposer: Layout, ActionMenu: ({ groups }: any) => React.createElement("button", { "aria-label": "More actions", "data-actions": groups.flatMap((group: any) => group.actions.map((action: any) => action.label)).join(",") }, "…") };
    if (id === "@medusajs/ui") return { ...ui, toast: { success() {} }, usePrompt: () => async () => true };
    if (id === "react-router-dom") return { ...router, useRevalidator: () => ({ revalidate() { revalidations++; } }), useParams: () => ({ id: list.id }), useLocation: () => ({ pathname: scope === "company" ? "/b2b/company-wishlists/private_list_id" : "/b2b/product-lists/private_list_id", search: "", hash: "" }) };
    if (id.endsWith("/list-form")) return { ListForm: (props: any) => { editor = props; return null; } };
    if (id.endsWith("/item-form")) return { ItemForm: () => null };
    return nativeRequire(id);
  } });
  const html = renderToStaticMarkup(React.createElement(router.MemoryRouter, {}, React.createElement(ui.TooltipProvider, {}, React.createElement(exports.default))));
  return { html, visible: html.replace(/<[^>]*>/g, ""), exports, list, editor: () => editor, revalidations: () => revalidations };
}

test("merchant company wishlist detail exposes company, title and products without write controls or technical IDs", () => {
  const { html, visible } = render("company");
  assert.match(visible, /Atelier replenishment/);
  assert.match(visible, /Atelier Rivage/);
  assert.match(visible, /Glove/);
  assert.doesNotMatch(visible, /private_list_id|company_private_id/);
  assert.doesNotMatch(visible, /Add product|Edit quantity|Delete|Remove|Edit/);
  assert.doesNotMatch(html, /data-actions=/);
});

test("merchant product list actions use the native ellipsis menu", () => {
  const { html, visible } = render("template");
  assert.match(html, /aria-label="More actions"/);
  assert.match(html, /data-actions="Edit,Delete"/);
  assert.match(visible, /Add product/);
  assert.doesNotMatch(visible, /private_list_id/);
});

test("list detail breadcrumb uses the actual loaded title", async () => {
  const { exports, list } = render("company");
  assert.equal(typeof exports.loader, "function");
  const loaded = await exports.loader({ params: { id: list.id } });
  assert.equal(exports.handle.breadcrumb({ loaderData: loaded }), list.title);
});


test("saving a template rename refreshes its native breadcrumb loader", () => {
  const ui = render("template");
  ui.editor().onSaved();
  assert.equal(ui.revalidations(), 1);
});
