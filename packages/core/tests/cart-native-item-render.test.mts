import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { adaptNativeCartItem } from "../build/generation/adapt-cart-detail.mts";

const require = createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui") as typeof import("@medusajs/ui");
const native = fileURLToPath(new URL("../../dashboard/src/", import.meta.url));
const file = path.join(native, "routes/orders/order-detail/components/order-summary-section/order-summary-section.tsx");
const original = await readFile(file, "utf8");
const adapted = adaptNativeCartItem(file, original);
// Render the actual pinned native Item block, not a reconstruction. Order-only
// breakdown helpers stay unmounted in these fixtures; the real bundle includes them.
const item = adapted.slice(adapted.indexOf("const Item = ({"), adapted.indexOf("type ExtendedReturn"));
const result = await build({ stdin: { contents: `import {Text,Copy,StatusBadge,Tooltip} from '@medusajs/ui'; import {ReceiptPercent} from '@medusajs/icons'; import {useTranslation} from 'react-i18next'; import {Thumbnail} from ${JSON.stringify(path.join(native, "components/common/thumbnail/thumbnail.tsx"))}; import {getLocaleAmount} from ${JSON.stringify(path.join(native, "lib/money-amount-helpers.ts"))}; ${item}\nexport {Item};`, loader: "tsx", resolveDir: native }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", plugins: [{ name: "native-boundary", setup(builder) {
  builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|@medusajs\/ui|@medusajs\/icons)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
  builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "locale", namespace: "boundary" }));
  builder.onLoad({ filter: /.*/, namespace: "boundary" }, () => ({ loader: "js", contents: "export const useTranslation=()=>({t:key=>key});" }));
} }] });
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
stop();
const line = { id: "item", title: "Real product", thumbnail: "https://images.example.test/product.jpg", variant_sku: "SKU-REAL", variant: { manage_inventory: true, options: [{ value: "Blue" }, { value: "Medium" }], inventory_items: [] }, quantity: 2, unit_price: 12.34, subtotal: 24.68 };
const render = (cartView: boolean, value: any = line) => renderToStaticMarkup(React.createElement(TooltipProvider, { children: React.createElement(loaded.Item, { item: value, currencyCode: "eur", returns: [], claims: [], exchanges: [], cartView }) }));
test("Cart uses native product thumbnail, SKU, variants, price, quantity and subtotal without Order allocation states", () => {
  const html = render(true);
  for (const text of ["Real product", "SKU-REAL", "Blue", "Medium", "12.34", "24.68", "product.jpg"]) assert.ok(html.includes(text), text);
  assert.ok(html.includes("grid-cols-3"));
  assert.ok(!html.includes("notAllocatedLabel"));
  assert.ok(!html.includes("allocatedLabel"));
});
test("the native Order default still displays its real allocation status", () => {
  const html = render(false, { ...line, detail: { fulfilled_quantity: 0 } });
  assert.ok(html.includes("orders.reservations.notAllocatedLabel"));
});
test("missing Cart amount remains unknown rather than becoming zero", () => {
  const html = render(true, { ...line, unit_price: null, subtotal: null });
  assert.equal((html.match(/—/g) || []).length, 2);
  assert.ok(!html.includes("0.00"));
});
test("adaptation leaves all other native source files untouched and fails closed on upstream drift", () => {
  assert.equal(adaptNativeCartItem("another-file.tsx", original), original);
  assert.throws(() => adaptNativeCartItem(file, original.replace("const Item = ({", "const DifferentItem = ({")), /boundary changed/);
});
