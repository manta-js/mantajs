import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// Native Admin build-time settings, supplied here as they are by admin-bundler.
Object.assign(globalThis, { __BACKEND_URL__: "/", __AUTH_TYPE__: "session", __JWT_TOKEN_STORAGE_KEY__: "medusa_auth_token", __BASE__: "/app" });
const require = createRequire(import.meta.url);
const i18next = require("i18next") as typeof import("i18next").default;
const { initReactI18next } = require("react-i18next") as typeof import("react-i18next");
await i18next.use(initReactI18next).init({ lng: "en", fallbackLng: "en", resources: {}, interpolation: { escapeValue: false } });
const { PermissionsProvider } = require("@medusajs/dashboard/hooks") as typeof import("@medusajs/dashboard/hooks");
const { default: SettingsPage, config: settingsConfig } = require("../src/admin/routes/settings/lists/page.tsx") as { default: React.ComponentType; config: { label: string; translationNs: string } };
const { config: companyConfig } = require("../src/admin/routes/b2b/company-wishlists/page.tsx") as { config: { label: string; translationNs: string } };
const { config: productConfig } = require("../src/admin/routes/b2b/product-lists/page.tsx") as { config: { label: string; translationNs: string } };
const legacy = require("../src/admin/routes/lists/page.tsx") as { config?: unknown };
function render(page: React.ComponentType, permissions: ("store:read" | "store:update")[]) {
  return renderToStaticMarkup(React.createElement(PermissionsProvider, { policy: { permissions } }, React.createElement(page)));
}
test("native settings expose independent feature controls and hide the page without read permission", () => {
  const html = render(SettingsPage, ["store:read", "store:update"]);
  for (const label of ["Enable Lists", "Personal lists", "Company wishlists", "Product lists", "preserves lists"]) assert.ok(html.includes(label), label);
  assert.equal(render(SettingsPage, []), "");
  assert.equal((html.match(/role="switch"/g) || []).length, 4);
  assert.ok(!render(SettingsPage, ["store:read"]).includes('role="switch"'));
});


test("Company and Product list entries share the Lists namespace without a duplicate legacy menu", () => {
  assert.equal(companyConfig.label, "Company wishlists");
  assert.equal(productConfig.label, "Product lists");
  for (const config of [settingsConfig, companyConfig, productConfig]) assert.equal(config.translationNs, "manta-lists");
  assert.equal(legacy.config, undefined);
});


test("native list columns render distinct products, references and units without inventing unknown products", () => {
  const { createListColumns } = require("../src/admin/components/list-columns.tsx") as { createListColumns: () => { id?: string; header?: unknown; cell?: (props: { row: { original: Record<string, unknown> } }) => React.ReactNode }[] };
  const columns = createListColumns();
  const row = { product_count: 2, reference_count: 3, quantity_total: 12 };
  for (const [id, header, value] of [["products", "Products", "2"], ["references", "References", "3"], ["units", "Total quantity", "12"]]) {
    const column = columns.find(column => column.id === id); assert.ok(column); assert.equal(column.header, header); assert.equal(typeof column.cell, "function");
    const html = renderToStaticMarkup(React.createElement("td", null, column.cell!({ row: { original: row } })));
    assert.equal(html, `<td>${value}</td>`);
  }
  const products = columns.find(column => column.id === "products")!;
  assert.equal(renderToStaticMarkup(React.createElement("td", null, products.cell!({ row: { original: { ...row, product_count: null } } }))), "<td>—</td>");
  assert.equal(renderToStaticMarkup(React.createElement("td", null, products.cell!({ row: { original: { ...row, product_count: 0 } } }))), "<td>0</td>");
});


test("rendered row links keep personal inspection separate from canonical B2B lists", () => {
  const { MemoryRouter } = require("react-router-dom") as typeof import("react-router-dom");
  const { createListColumns } = require("../src/admin/components/list-columns.tsx") as { createListColumns: () => { cell?: (props: { row: { original: Record<string, unknown> } }) => React.ReactNode }[] };
  for (const [scope, path] of [["company", "/b2b/company-wishlists"], ["template", "/b2b/product-lists"], ["personal", "/lists"]]) {
    const cell = createListColumns()[0].cell!({ row: { original: { id: "list_visible", scope, title: "My selection" } } });
    const html = renderToStaticMarkup(React.createElement(MemoryRouter, null, cell));
    assert.ok(html.includes(`href="${path}/list_visible"`), html);
  }
});

test("Company wishlists use the requested singular and plural French labels", async () => {
  const { label } = require("../src/admin/i18n") as typeof import("../src/admin/i18n");
  await i18next.changeLanguage("fr");
  try {
    assert.equal(label("Company wishlists"), "Wishlists d’entreprise");
    assert.equal(label("Company wishlist"), "Wishlist d’entreprise");
    assert.ok(render(SettingsPage, ["store:read"]).includes("Wishlists d’entreprise"));
  } finally { await i18next.changeLanguage("en"); }
});
