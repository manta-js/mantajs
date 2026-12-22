import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createElement, useState } from "react";
import { jsx, jsxs, Fragment } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = readFileSync(
  new URL(
    "../src/admin/shared/components/revision-drawer.tsx",
    import.meta.url,
  ),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});
const dependencies = {
  jsx,
  jsxs,
  Fragment,
  useState,
  Text: "span",
  Image: "svg",
  Heading: "h2",
  Container: "section",
  Divider: "hr",
  Drawer: Object.assign(({ children }: any) => children, {
    Content: "section",
    Header: "header",
    Body: "div",
    Title: "h1",
    Description: "p",
  }),
  useTranslation: () => ({
    t: (_: string, fallback: string, vars?: { count: number }) =>
      fallback.replace("{{count}}", String(vars?.count)),
    i18n: { language: "en" },
  }),
  useDate: () => ({ getFullDate: ({ date }: any) => date }),
  money: (v: number, c: string) => v + " " + c,
};
const drawer = runInNewContext(outputText + ";exports.RevisionDrawer", {
  exports: {},
  require: () => dependencies,
});
const render = (snapshot?: any, action = "published") =>
  renderToStaticMarkup(
    createElement(drawer, {
      version: 2,
      entry: { action, revision: 3, created_at: "2026-12-18", snapshot },
      onClose: () => {},
    }),
  );
const terms = {
  currency_code: "eur",
  items: [
    {
      id: "1",
      title: "Pace",
      variant_title: "XS",
      variant_sku: "TEE-XS",
      thumbnail: "http://127.0.0.1:9011/static/tee.webp",
      quantity: 3,
      unit_price: 12,
      total: 36,
    },
  ],
  item_subtotal: 36,
  shipping_total: 0,
  tax_total: 0,
  total: 36,
  metadata: { secret: "private note" },
};
test("uses the frozen revision without treating deferred shipping as free", () => {
  const html = render(terms);
  for (const expected of [
    "Version 2",
    "Pace",
    "TEE-XS",
    "Summary",
    "3x",
    "12 eur",
    "3 items",
    "(XS)",
    "repeat(auto-fit, minmax(min(100%, 19rem), 1fr))",
    "grid-cols-3",
    "Estimated total",
    "36 eur",
    "Calculated at checkout",
    "/static/tee.webp",
  ])
    assert.ok(html.includes(expected), expected);
  assert.doesNotMatch(html, /127\.0\.0\.1|private note|>0 eur</);
});
test("uses the address, shipping and totals of the selected revision", () => {
  const html = render({
    ...terms,
    shipping_address: { address_1: "Rue du port", city: "Lyon" },
    shipping_methods: [{ id: "m", name: "Express" }],
    shipping_total: 5,
    tax_total: 8,
    total: 49,
  });
  for (const expected of ["Lyon", "Express", "5 eur", "8 eur", "49 eur"])
    assert.ok(html.includes(expected), expected);
  assert.doesNotMatch(html, /Estimated total|Calculated at checkout/);
});
test("missing snapshot never falls back to live terms", () => {
  assert.match(render(), /Published revision unavailable/);
});
test("the cart drawer uses the original terms without a publication number", () => {
  const html = render(terms, "transferred");
  assert.match(html, /Original cart/);
  assert.match(html, /TEE-XS/);
  assert.doesNotMatch(html, /Version/);
});
test("an incomplete cart keeps unavailable amounts unknown", () => {
  const html = render(
    { currency_code: "eur", items: [{ quantity: 4, title: "Pace" }] },
    "transferred",
  );
  assert.match(html, /4x/);
  assert.match(html, /—/);
  assert.doesNotMatch(html, /0 eur|NaN|undefined/);
});
