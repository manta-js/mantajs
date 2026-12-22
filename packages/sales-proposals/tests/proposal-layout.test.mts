import { draftPromotionPermissions } from "../src/admin/shared/commerce/promotion-permissions.ts";
import { publishedVersions } from "../src/admin/shared/lib/proposal-history.ts";
import {changedTerms} from "../src/admin/shared/lib/changed-terms.ts";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";

// Exercise the route's actual render decisions. The Core host tests cover
// the Medusa sections inside ProposalDocument, including the archived path.
const source = readFileSync(new URL("../src/admin/shared/components/negotiation-detail.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

for (const origin of ["customer","merchant"]) for (const status of ["requested", "draft", "published", "changes_requested", "confirmed", "withdrawn", "cancelled", "expired"]) {
  test("native proposal document for " + status + " from " + origin, async () => {
    const snapshot = { display_id: 3, items: [{ quantity: 4 }], total: 68 };
    const proposal = {
      origin, id: "p", draft_order_id: "draft", status, revision: 2,
      draft_order: { ...snapshot, total: 78 },
      history: [
        { action: "published", snapshot: { ...snapshot, total: 80 } },
        { action: "published", snapshot },
      ],
    };
    const calls: any[] = [];
    const actions: any[] = [];
    const posts: any[] = [];
    let allowed = false;
    let canReadPromotions = false;
    function render(type: unknown, props: any) {
      if (type === "ActionMenu") actions.push(...props.groups.flatMap((group: any) => group.actions));

      if (type === "ProposalDocument") calls.push(props);
      return { type, props };
    }
    const dependencies: Record<string, unknown> = {
      draftPromotionPermissions, publishedVersions, changedTerms, ActionMenu: "ActionMenu", Drawer: {}, jsx: render, jsxs: render, ProposalDocument: "ProposalDocument",
      useTranslation: () => ({t: (_: string, fallback: string) => fallback}),
      usePermissions: () => ({hasPermission: () => allowed, hasAllPermissions: (permissions: string[]) => allowed && (canReadPromotions || !permissions.includes("promotion:read"))}),
      usePrompt: () => async () => true, api: async (...args: any[]) => posts.push(args), useParams: () => ({negotiation_id: "p"}),
      useResource: () => ({refresh: () => {}, data: {sales_proposal: proposal}}),
      useEffect: () => {}, useRef: () => ({current: false}), useLocation: () => ({pathname:"/p"}),
      useState: (initial: unknown) => [initial, () => {}],
      label: String, negotiationStatusColor: () => "grey",
    };
    const page = runInNewContext(outputText + ";exports.NegotiationDetail", {
      exports: {}, require: () => dependencies,
    });
    page({kind:"sales-proposals"});
    assert.equal(calls.length, 1);
    assert.equal(actions.length, 0);
    allowed = true;
    canReadPromotions = true;
    page({kind:"sales-proposals"});
    const active = ["draft","published","changes_requested"].includes(status);
    assert.equal(actions.some(action => /print|pdf/i.test(action.label)), false);
    const cancel = actions.filter(action => action.label === "Cancel proposal");
    assert.equal(cancel.length, active ? 1 : 0);
    if (active) {
      await cancel[0].onClick();
      assert.equal(posts.length, 1);
      assert.equal(posts[0][0], "/admin/b2b/sales-proposals/p/" + (origin === "customer" ? "cancel" : "withdraw"));
      assert.equal(posts[0][1], "POST");
      assert.equal(posts[0][2].revision, 2);
    }
    assert.equal(calls[0].summaryAfter, null);
    const doc = calls[1];
    assert.equal(Boolean(doc.summaryActions), active || status === "requested");
    if (doc.summaryActions) {
      const [edit] = doc.summaryActions.props.groups[0].actions;
      assert.equal(edit.label, "Edit items");
      assert.equal(edit.to, "/b2b/sales-proposals/p/items");
      const [promotions] = doc.summaryActions.props.groups[1].actions;
      assert.equal(promotions.label, "Edit promotions");
      assert.equal(promotions.to, "/b2b/sales-proposals/p/promotions");
      assert.equal(actions.filter(a => a.to === edit.to).length, 1);
    }
    assert.equal(actions.some(a => a.label === "Decline request"), status === "requested");
    assert.equal(actions.some(action=>action.label==="Write a message"),false);
    assert.equal(doc.draftId, "draft");
    assert.ok(doc.mainAfter && doc.sidebarAfter);
    assert.equal(Boolean(doc.summaryAfter), status === "draft");
    if (status === "confirmed") {
      assert.equal(doc.archivedOrder.total, 68);
      assert.notEqual(doc.archivedOrder.items, snapshot.items);
    } else assert.equal(doc.archivedOrder, undefined);
    canReadPromotions = false;
    page({kind:"sales-proposals"});
    if (doc.summaryActions) {
      const entries = calls[2].summaryActions.props.groups.flatMap((group: any) => group.actions);
      assert.deepEqual(Array.from(entries, (entry: any) => entry.label), ["Edit items"]);
    }
  });
}
