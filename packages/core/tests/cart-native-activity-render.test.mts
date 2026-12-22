import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { adaptNativeCartActivity } from "../build/generation/adapt-cart-activity.mts";
const require = createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui") as typeof import("@medusajs/ui");
const native = fileURLToPath(new URL("../../dashboard/src/", import.meta.url));
const timeline = await readFile(path.join(native, "routes/orders/order-detail/components/order-activity-section/order-timeline.tsx"), "utf8");
const adapted = adaptNativeCartActivity(timeline);
// Actual native presentation blocks, without mounting the unrelated Order data hooks.
const presentation = adapted.slice(adapted.indexOf("type OrderActivityItemProps"), adapted.indexOf("/**\n * TODO: Add once notes are supported."));
const section = await readFile(new URL("../src/admin/commerce/cart-activity-native.tsx.source", import.meta.url), "utf8");
const result = await build({ stdin: { contents: section, loader: "tsx", resolveDir: native }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", plugins: [{ name: "native-activity-boundary", setup(builder) {
  builder.onResolve({ filter: /order-timeline$/ }, () => ({ path: "native", namespace: "actual-timeline" }));
  builder.onLoad({ filter: /.*/, namespace: "actual-timeline" }, () => ({ loader: "tsx", contents: `import {Text,Tooltip,clx} from '@medusajs/ui';import {Collapsible as RadixCollapsible} from 'radix-ui';import {useState} from 'react';import {useTranslation} from 'react-i18next';const useDate=()=>({getFullDate:({date})=>String(date),getRelativeDate:date=>String(date)});const ActivityItems=()=>null;${presentation}`, resolveDir: native }));
  builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }));
  builder.onResolve({ filter: /^radix-ui$/ }, () => ({ path: "radix", namespace: "radix-cjs" }));
  builder.onLoad({ filter: /.*/, namespace: "radix-cjs" }, () => ({ loader: "js", contents: `import pkg from ${JSON.stringify(pathToFileURL(require.resolve("radix-ui")).href)};export const Collapsible=pkg.Collapsible;` }));
  builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|@medusajs\/ui)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
  builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "locale", namespace: "locale" }));
  builder.onLoad({ filter: /.*/, namespace: "locale" }, () => ({ loader: "js", contents: 'export const useTranslation=()=>({t:(key,args)=>key==="orders.activity.showMoreActivities"?`Show ${args.count} more activities`:key});' }));
} }] });
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`); stop();
const activities = Array.from({ length: 5 }, (_, i) => ({ id: `action-${i}`, title: `Action ${i}`, timestamp: `2026-12-11T1${5-i}:00:00Z`, children: React.createElement("span", null, `Actor ${i}`) }));
const render = (rows = activities) => renderToStaticMarkup(React.createElement(TooltipProvider, { children: React.createElement(loaded.NativeCartActivity, { activities: rows }) }));
test("Cart timeline mounts actual native activity grid, connectors, compact labels and collapse policy", () => {
  const html = render();
  assert.ok(html.includes("grid-cols-[20px_1fr]"));
  assert.ok(html.includes("shadow-borders-base"));
  assert.ok(html.includes("bg-ui-border-base"));
  assert.ok(html.includes("Action 0")); assert.ok(html.includes("Action 1")); assert.ok(html.includes("Action 4"));
  assert.ok(html.includes("Show 2 more activities"));
  assert.ok(!html.includes("Actor 2"), "native middle activity content begins collapsed");
  assert.ok(html.includes("Actor 0")); assert.ok(html.includes("Actor 4"));
  assert.ok(!html.includes("<ol"), "old custom timeline removed");
});
test("native short timeline keeps all three actions visible and upstream drift fails closed", () => {
  const html = render(activities.slice(0, 3));
  for (const i of [0,1,2]) assert.ok(html.includes(`Action ${i}`));
  assert.ok(!html.includes("more activities"));
  assert.throws(() => adaptNativeCartActivity(timeline.replace("const OrderActivityItem = (", "const DifferentItem = (")), /component changed/);
});

test("the B2B order timeline merges optional history using conversion time for placement", () => {
  assert.match(adapted, /NativeOrderActivityHost orderId=\{order.id\}/);
  assert.match(adapted, /placedTotal \?\? initialOrder.total/);
  assert.match(adapted, /placedAt \?\? initialOrder.created_at/);
  assert.match(adapted, /\.\.\.additional/);
  assert.throws(() => adaptNativeCartActivity(timeline.replace("const items = useActivityItems(order)", "")), /timeline changed/);
});

test("conversion hides draft activity, keeps later edits and leaves direct orders intact", async () => {
  const { runInNewContext } = await import("node:vm");
  const block = adapted.slice(adapted.indexOf("const placedTime ="), adapted.indexOf("const sortedActivities ="));
  const items = [
    { timestamp: "2026-12-21T16:13:21.607Z" },
    { timestamp: "2026-12-21T16:13:35.716Z" },
    { timestamp: new Date("2026-12-21T17:00:00Z") },
  ];
  const visible = (placedAt?: string) => runInNewContext(block + "\norderItems", { placedAt, items });
  assert.deepEqual(visible("2026-12-21T16:13:35.716Z"), items.slice(1));
  assert.equal(visible(), items);
});
