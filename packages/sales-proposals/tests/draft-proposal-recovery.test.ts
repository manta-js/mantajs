import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import * as actualApi from "../src/admin/shared/lib/api";

// Actual widget, native UI and publication HTTP helper. The observed merchant
// response/session and local state host are boundaries, not a browser receipt.
function mount(initial: any, permissions = ["order:read", "order:update"]) {
  let observed = initial;
  const state: any[] = [];
  let cursor = 0, refreshes = 0;
  const destinations: string[] = [];
  const file = new URL("../src/admin/shared/components/draft-proposal.tsx", import.meta.url);
  const nativeRequire = createRequire(file), exports: any = {};
  vm.runInContext(ts.transpileModule(readFileSync(file, "utf8") + "\nexport { PublishDraftProposal };", { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, vm.createContext({ exports, console, require(id: string) {
    if (id === "react") return { useState(value: any) { const index = cursor++; if (!(index in state)) state[index] = value; return [state[index], (next: any) => { state[index] = typeof next === "function" ? next(state[index]) : next; }]; } };
    if (id === "react-i18next") return { useTranslation: () => ({ t: (key: string, fallback: string) => fallback || key }) };
    if (id === "@mantajs/core/admin-draft-host") return { DraftHeaderAction: ({ children }: any) => children };
    if (id === "@medusajs/dashboard/hooks") return { PermissionGuard: ({ permission, children }: any) => permissions.includes(permission) ? children : null };
    if (id === "@tanstack/react-query") return { useQueryClient: () => ({ invalidateQueries: async () => {} }) };
    if (id === "react-router-dom") return { ...nativeRequire(id), useNavigate: () => (path: string) => { destinations.push(path); } };
    if (id === "../lib/api") return { ...actualApi, useResource: () => ({ data: observed, loading: false, refresh() { refreshes++; } }) };
    return nativeRequire(id);
  } }));
  function tree(): ReactElement { cursor = 0; return exports.PublishDraftProposal({ draftId: "order_A" }); }
  function render() {
    const { TooltipProvider } = nativeRequire("@medusajs/ui");
    return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(TooltipProvider, { children: tree() })));
  }
  function nodes(element: any): any[] {
    if (!element || typeof element !== "object") return [];
    return [element, ...[element.props?.children].flat(Infinity).flatMap(child => nodes(child))];
  }
  const publish = () => nodes(tree()).find(node => typeof node.props?.onClick === "function" && node.props.children === "Convert to sales proposal");
  return { render, publish, destinations, refreshes: () => refreshes, observe: (next: any) => { observed = next; } };
}
const preparation = { draft_version: 7, proposition: { id: "proposal_A", revision: 3, status: "draft", stage: "preparation", origin: "merchant" } };
test("private linked preparations retain publication instead of offering a workspace that would404", () => {
  const widget = mount(preparation);
  assert.ok(widget.render().includes("Convert to sales proposal"));
  assert.ok(!widget.render().includes("<h2"), "publication is an action, without a second document card");
  assert.ok(!widget.render().includes("Open proposal"));
  assert.ok(!widget.render().includes('href="/b2b/sales-proposals/proposal_A"'));
  assert.equal(widget.publish().props.disabled, false);
});
test("failed publication stays recoverable and a new explicit click reuses the same observed proposition", async t => {
  const calls: any[] = [];
  let repaired = false;
  t.mock.method(globalThis, "fetch", async (path: any, init: any) => {
    calls.push({ path, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(repaired ? { proposition: { id: "proposal_A", origin: "merchant", status: "published" } } : { message: "Add at least one item" }), { status: repaired ? 200 : 400, headers: { "content-type": "application/json" } });
  });
  const widget = mount(preparation);
  await widget.publish().props.onClick();
  assert.equal(calls.length, 1);
  assert.ok(widget.render().includes("Add at least one item"));
  assert.ok(widget.render().includes("Convert to sales proposal"));
  assert.ok(!widget.render().includes("Open proposal"));
  assert.deepEqual(widget.destinations, []);
  assert.equal(widget.refreshes(), 1);
  repaired = true;
  widget.observe({ ...preparation, draft_version: 8 });
  await widget.publish().props.onClick();
  assert.deepEqual(calls, [{ path: "/admin/b2b/draft-orders/order_A/proposal", body: { draft_version: 7, revision: 3 } }, { path: "/admin/b2b/draft-orders/order_A/proposal", body: { draft_version: 8, revision: 3 } }]);
  assert.deepEqual(widget.destinations, ["/b2b/sales-proposals/proposal_A"]);
});
test("engaged revisions open the actual installed workspace even while status is draft", () => {
  for (const [origin, family] of [["merchant", "sales-proposals"], ["customer", "quote-requests"]]) {
    const path = `/b2b/${family}/proposal_A`;
    const widget = mount({ ...preparation, proposition: { ...preparation.proposition, stage: "negotiation", origin, path } });
    const html = widget.render();
    assert.ok(html.includes(`href="${path}"`));
    assert.ok(html.includes(origin === "customer" ? "Open quotation" : "Open proposal"));
    assert.ok(!html.includes("Convert to sales proposal"));
  }
});
test("missing workspaces never create a broken link or allow accidental republishing", () => {
  const widget = mount({ ...preparation, proposition: { ...preparation.proposition, stage: "negotiation" } });
  const html = widget.render();
  assert.ok(html.includes("The negotiation workspace is unavailable."));
  assert.ok(!html.includes("Open proposal"));
  assert.ok(!html.includes("Convert to sales proposal"));
});
test("read-only merchant still cannot publish a private linked preparation", () => {
  const widget = mount(preparation, ["order:read"]);
  assert.ok(!widget.render().includes("Convert to sales proposal"));
});
