import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CommercialSnapshot } from "../src/admin/shared/components/snapshot";

test("commercial recap explains an applied backend discount without recalculating the total", () => {
  const html = renderToStaticMarkup(
    createElement(CommercialSnapshot, {
      snapshot: {
        currency_code: "eur",
        items: [
          {
            id: "line_1",
            title: "Demo bag",
            quantity: 2,
            unit_price: 10,
            total: 18,
          },
        ],
        item_subtotal: 20,
        shipping_total: 0,
        tax_total: 0,
        discount_total: 2,
        total: 18,
      },
    }),
  );
  const text = html.replace(/<[^>]*>/g, "");
  assert.match(text, /Discount:\s*[−-]€2\.00/);
  assert.match(text, /Total:\s*€18\.00/);
});

test("a recap without a discount does not invent an adjustment", () => {
  const html = renderToStaticMarkup(
    createElement(CommercialSnapshot, {
      snapshot: {
        currency_code: "eur",
        items: [],
        subtotal: 20,
        shipping_total: 0,
        tax_total: 0,
        discount_total: 0,
        total: 20,
      },
    }),
  );
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ""), /Discount:/);
});
