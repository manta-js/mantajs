import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { adaptCoreDraftManagement } from "../build/generation/adapt-core-draft-management.mts";

// Render the real native GeneralSection's action tree. The generated source is
// the existing build input, not a copied implementation or a browser receipt.
const source = adaptCoreDraftManagement(await readFile(new URL("../src/admin/commerce/draft-source.mjs", import.meta.url), "utf8"));
const start = source.indexOf("var GeneralSection = ({ order }) => {");
const end = source.indexOf("// src/admin/components/draft-orders/json-view-section.tsx", start);
assert.ok(start >= 0 && end > start, "native GeneralSection boundary must be reviewed if upstream changes");
const native = source.slice(start, end);
function render(management?: { bound: boolean; locked: boolean }, canEdit = true) {
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const context = vm.createContext({
    jsx, jsxs: jsx, Container: "Container", Heading: "Heading", Copy: "Copy", Text: "Text", Badge: "Badge", Link: "Link", Skeleton: "Skeleton", ActionMenu: "ActionMenu", Channels: "Channels", Trash: "Trash",
    EDIT_DRAFT_ORDER_SALES_CHANNEL_PERMISSIONS: ["order:update", "sales_channel:read"],
    useSpacePath: () => (path: string) => path,
    useNavigate: () => () => {},
    usePermissions: () => ({ hasPermission: (permission: string) => permission === "order:delete", hasAllPermissions: () => canEdit }),
    useDeleteDraftOrder: () => ({ mutateAsync() {}, isPending: false }),
    useRegion: () => ({ isPending: false, isError: false }),
    useDate: () => ({ getFullDate: () => "date" }),
    useTranslation: () => ({ t: (key: string) => key }),
    toast: { error() {} },
  });
  const GeneralSection = vm.runInContext(native + ";GeneralSection", context);
  return JSON.stringify(GeneralSection({ order: { id: "draft_A", display_id: 1, created_at: "2026-12-11", sales_channel: { name: "Current channel" }, draft_management: management } }));
}
test("native Core draft menu hides the sales-channel action for every linked stage", () => {
  assert.ok(render().includes("salesChannels.editSalesChannel"));
  assert.ok(!render({ bound: true, locked: false }).includes("salesChannels.editSalesChannel"));
  assert.ok(!render({ bound: true, locked: true }).includes("salesChannels.editSalesChannel"));
  assert.ok(!render(undefined, false).includes("salesChannels.editSalesChannel"));
});
