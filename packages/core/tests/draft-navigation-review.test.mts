import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { adaptCoreDraftManagement } from "../build/generation/adapt-core-draft-management.mts";
test("the visible native sales-channel action has a registered Core screen and route",async()=>{
  const generator=await readFile(new URL('../build/generate.mts',import.meta.url),'utf8');
  const route=await readFile(new URL('../src/admin/routes/b2b/draft-orders/[id]/@sales-channel/page.tsx',import.meta.url),'utf8');
  assert.ok(generator.includes('draftSalesChannel: "/draft-orders/:id/sales-channel"'));
  assert.ok(route.includes('commerceScreen("draftSalesChannel")'));
  assert.ok(route.includes('export const handle = view.handle'));
});
test("native Customer draft columns stay in their original positions after Company insertion",async()=>{
  const source=await readFile(new URL('../src/admin/commerce/use-space-draft-columns.tsx.source',import.meta.url),'utf8');
  assert.ok(source.includes('...columns.slice(0, index), companyColumn, ...columns.slice(index)'));
  assert.doesNotMatch(source,/b2b_contact|columns.filter/);
});
test("linked draft runtime removes forbidden actions and redirects published drafts to their own editor",()=>{
  const native='const canEditSalesChannel = hasAllPermissions(EDIT_DRAFT_ORDER_SALES_CHANNEL_PERMISSIONS);\nconst canDelete = hasPermission("order:delete");\nvar Footer = ({ order }) => {\nreturn /* @__PURE__ */ jsx("div", {});\n};\n// src/admin/routes/draft-orders/[id]/page.tsx\n\treturn /* @__PURE__ */ jsx(LayoutComposer, {\n\t\twidgetsZonePrefix: "draft_order.details",';
  const adapted=adaptCoreDraftManagement(native);
  assert.ok(adapted.includes('!order.draft_management?.bound'));
  assert.ok(adapted.includes('return !canConvertCompanyDraft ? null'));
  assert.ok(adapted.includes('order.draft_management?.locked)'));
  assert.ok(adapted.includes('order.draft_management.path || \"/b2b/draft-orders\"')); 
  assert.throws(()=>adaptCoreDraftManagement('changed native source'),/boundary changed/);
});
