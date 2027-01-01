import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const { MemoryRouter } = require("react-router-dom");
const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");
const { TooltipProvider } = require("@medusajs/ui");
const i18next = require("i18next");
const { initReactI18next } = require("react-i18next");

test("generated picker identifies its upstream module without a machine-specific path", async () => {
  const bundle = await readFile(new URL("../src/admin/commerce/product-select-native.js", import.meta.url), "utf8");
  const sourceLabels = bundle.split("\n").filter(line => line.startsWith("// draft-selection:"));
  assert.deepEqual(sourceLabels, ["// draft-selection:@medusajs/draft-order/admin"]);
});

// Exercise the real generated native Draft Add items table and variant cells.
// This SSR seam does not claim browser interaction or a connected catalog.
test("public product picker renders native variant columns and respects existing selection", async () => {
  Object.assign(globalThis, { __BACKEND_URL__: "/", __AUTH_TYPE__: "session", __JWT_TOKEN_STORAGE_KEY__: "medusa_auth_token" });
  await i18next.use(initReactI18next).init({ lng: "en", resources: { en: { translation: {fields: { product: "Product", variant: "Variant", sku: "SKU" }, draftOrders: { items: { stock: "Stock" } }, filters: { searchLabel: "Search" } } } }, interpolation: { escapeValue: false } });
  const { NativeProductSelectTable } = require("../src/admin/commerce/product-select-native.js");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const query = { q: undefined, order: undefined, offset: undefined, limit: 50, fields: "*inventory_items.inventory.location_levels,+inventory_quantity,+manage_inventory" };
  client.setQueryData(["product-variants", query], {
    variants: [{ id: "variant_existing", title: "Large", sku: "GLOVE-L", product: { title: "Workshop glove", thumbnail: null }, manage_inventory: false, created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-01T12:00:00Z" }], count: 51,
  });
  try {
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, {}, createElement(TooltipProvider, {}, createElement(NativeProductSelectTable, {
      selectedIds: [], disabledIds: ["variant_existing"], onSelectionChange() {},
    })))));
    const visible = html.replace(/<[^>]*>/g, "");
    for (const word of ["Product", "Variant", "SKU", "Stock", "Workshop glove", "Large", "GLOVE-L"]) assert.ok(visible.includes(word), word);
    assert.match(html, /aria-checked="true"[^>]*disabled|disabled[^>]*aria-checked="true"/);
    assert.match(html, /placeholder="Search"/);
    assert.doesNotMatch(visible, /variant_existing/);
  } finally { client.clear(); }
});
