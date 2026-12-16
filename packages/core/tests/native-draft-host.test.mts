import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import { createRequire } from "node:module";
import { adaptCoreDraftRuntime } from "../build/generation/adapt-core-draft-runtime.mts";
import { adaptCommercialDraftRuntime } from "../build/generation/adapt-commercial-draft-runtime.mts";

const core = fileURLToPath(new URL("../src/admin/commerce/", import.meta.url));
const source = await readFile(path.join(core, "draft-source.mjs"), "utf8");
const nativeRoot = fileURLToPath(new URL("../../dashboard/src/", import.meta.url));
const output = adaptCoreDraftRuntime(source, nativeRoot, core);
function detail(host?: Record<string, unknown>, input = output, management?: Record<string, unknown>) {
  const start = input.indexOf("var NativeDraftDetail = () => {");
  assert.ok(start >= 0, "native document host must exist");
  const section = input.slice(start, input.indexOf("// src/admin/", start));
  const requested: unknown[] = [];
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const context = vm.createContext({
    jsx, jsxs: jsx, Fragment$1: "Fragment", LayoutComposer: Object.assign("Layout", { Entry: "Entry" }),
    GeneralSection: "GeneralSection", SummarySection: "SummarySection", ShippingSection: "ShippingSection",
    MetadataSection: "MetadataSection", JsonViewSection: "JsonViewSection", ActivitySection: "ActivitySection",
    CustomerSection: "CustomerSection", ActiveOrderChange: "ActiveOrderChange", PageSkeleton: "PageSkeleton", PermissionGuard: "PermissionGuard",
    CoreManagedDraftNavigate: "Navigate", useNativeDraftHost: () => host,
    useParams: () => ({ id: "route_draft" }),
    useOrder: (id: string) => { requested.push(id); return { order: { id, display_id: 1, draft_management: management } }; },
    useOrderChanges: () => ({ order_changes: [] }),
  });
  return { tree: vm.runInContext(section + ";NativeDraftDetail()", context), requested };
}
function nodes(value: any): any[] {
  if (!value || typeof value !== "object") return [];
  return [value, ...[value.props?.children].flat(Infinity).flatMap(nodes), ...Object.values(value.props?.sections ?? {}).flatMap(nodes)];
}
test("Core without Sales Proposals retains its native summary, company/address, activity and shipping entry", () => {
  const { tree, requested } = detail();
  assert.deepEqual(requested, ["route_draft"]);
  const types = nodes(tree).map(node => node.type);
  for (const section of ["GeneralSection", "SummarySection", "CustomerSection", "ActivitySection"]) assert.ok(types.includes(section));
  assert.ok(types.includes("ShippingSection"));
});
test("private Core proposal drafts suppress shipping only when the server enables Sales Proposals", () => {
  for (const enabled of [false, true]) {
    const { tree } = detail(undefined, output, { sales_proposals_enabled: enabled });
    assert.equal(nodes(tree).some(node => node.type === "ShippingSection"), !enabled);
  }
});
test("proposal host reads its bound draft and inserts negotiation sections into the native two-column layout", () => {
  const heading = { type: "ProposalHeading" }, summaryAfter = { type: "ConvertProposal" }, mainAfter = { type: "Messages" }, sidebarAfter = { type: "Versions" };
  const { tree, requested } = detail({ draftId: "bound_draft", readOnly: true, heading, summaryAfter, mainAfter, sidebarAfter });
  assert.deepEqual(requested, ["bound_draft"]);
  const types = nodes(tree).map(node => node.type);
  assert.ok(types.includes("ProposalHeading"));
  assert.ok(types.includes("Messages"));
  assert.ok(types.indexOf("Messages") < types.indexOf("MetadataSection"));
  assert.ok(types.indexOf("MetadataSection") < types.indexOf("JsonViewSection"));
  const main = nodes(tree).find(node => node.props?.sections)?.props.sections.main;
  assert.deepEqual(nodes(main).filter(node => typeof node.type === "string" && node.type.endsWith("Section")).map(node => node.type).slice(-2), ["MetadataSection", "JsonViewSection"]);
  assert.ok(types.includes("Versions"));
  assert.ok(types.includes("SummarySection"));
  assert.ok(types.includes("CustomerSection"));
  assert.ok(!types.includes("ActiveOrderChange"));
  assert.ok(!types.includes("GeneralSection"));
  assert.ok(!types.includes("ShippingSection"));
});
test("only native draft controls lose mutation permissions in a read-only proposal host", () => {
  const start = output.indexOf("const usePermissions = () => {");
  const end = output.indexOf("\n};", start) + 3;
  for (const readOnly of [false, true]) {
    const hook = vm.runInNewContext(output.slice(start, end) + ";usePermissions", {
      useNativeDraftHost: () => ({ readOnly }),
      nativeDraftPermissions: () => ({ hasPermission: () => true, hasAllPermissions: () => true }),
    });
    assert.equal(hook().hasPermission("order:read"), true);
    assert.equal(hook().hasPermission("order:update"), !readOnly);
    assert.equal(hook().hasAllPermissions(["order:update", "product:read"]), !readOnly);
  }
});
test("the native conversion footer follows the server proposal capability, independently of global plugin registration", () => {
  const start = output.indexOf("var SummarySection = ({ order }) => {");
  const section = output.slice(start, output.indexOf("var Item$1 =", start));
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  for (const installed of [false, true]) {
   for (const enabled of [false, true]) {
    const tree = vm.runInNewContext(section + `;SummarySection({order:{id:'draft',items:[],currency_code:'usd',draft_management:{sales_proposals_enabled:${enabled}}}})`, {
      jsx, jsxs: jsx, Container: "Container", Heading: "Heading", ActionMenu: "ActionMenu", Plus: "Plus", ReceiptPercent: "ReceiptPercent", Divider: "Divider", Total: "Total", Footer: "Footer", Fragment$1: "Fragment",
      EDIT_DRAFT_ORDER_PERMISSIONS: ["order:update"], EDIT_DRAFT_ORDER_PROMOTIONS_PERMISSIONS: ["order:update"],
      useNativeDraftHost: () => null,
      useDraftHeaderActionRegistered: () => installed,
      usePermissions: () => ({ hasPermission: () => true, hasAllPermissions: () => true }),
    });
    assert.equal(nodes(tree).some(node => node.type === "Footer"), !enabled);
   }
  }
});
test("proposal conversion occupies the native summary footer after totals and a dashed divider", () => {
  const start = output.indexOf("var SummarySection = ({ order }) => {");
  const section = output.slice(start, output.indexOf("var Item$1 =", start));
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const tree = vm.runInNewContext(section + ";SummarySection({order:{id:'draft',items:[],currency_code:'usd',draft_management:{sales_proposals_enabled:true}}})", {
    jsx, jsxs: jsx, Container: "Container", Heading: "Heading", ActionMenu: "ActionMenu", Plus: "Plus", ReceiptPercent: "ReceiptPercent", Divider: "Divider", Total: "Total", Footer: "Footer", Fragment$1: "Fragment",
    EDIT_DRAFT_ORDER_PERMISSIONS: ["order:update"], EDIT_DRAFT_ORDER_PROMOTIONS_PERMISSIONS: ["order:update"],
    useNativeDraftHost: () => ({ summaryAfter: { type: "ConvertProposal" } }),
    usePermissions: () => ({ hasPermission: () => false, hasAllPermissions: () => false }),
  });
  const rendered = nodes(tree);
  assert.ok(rendered.findIndex(node => node.type === "ConvertProposal") > rendered.findIndex(node => node.type === "Total"));
  const footer = rendered.find(node => node.type === "Fragment" && node.props.children?.some((child: any) => child?.type === "ConvertProposal"));
  assert.equal(footer.props.children[0].type, "Divider");
  assert.equal(footer.props.children[0].props.variant, "dashed");
  assert.ok(!rendered.some(node => node.type === "Footer"));
});
test("private draft proposal action and ellipsis share the native trailing action group", () => {
  const start = output.indexOf("var GeneralSection = ({ order }) => {");
  const section = output.slice(start, output.indexOf("// src/admin/", start));
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const tree = vm.runInNewContext(section + ";GeneralSection({order:{id:'draft',display_id:49,created_at:'2026-12-15',sales_channel:{name:'Store'},draft_management:{sales_proposals_enabled:true}}})", {
    jsx, jsxs: jsx, Container: "Container", Heading: "Heading", ActionMenu: "ActionMenu", Copy: "Copy", Badge: "Badge", Link: "Link", Skeleton: "Skeleton", Text: "Text", Channels: "Channels", Trash: "Trash", NativeDraftHeaderActions: "NativeDraftHeaderActions",
    EDIT_DRAFT_ORDER_SALES_CHANNEL_PERMISSIONS: ["order:update"],
    useNavigate: () => () => {}, usePermissions: () => ({ hasPermission: () => true, hasAllPermissions: () => true }),
    usePrompt: () => async () => true,
    useSpacePath: () => (path: string) => `/b2b${path}`,
    useDeleteDraftOrder: () => ({ mutateAsync: () => {}, isPending: false }), useRegion: () => ({ region: null }), getFullDate: () => "Dec 15, 2026",
  });
  const trailing = tree.props.children.at(-1);
  assert.equal(trailing.type, "div");
  assert.equal(trailing.props.className, "flex items-center gap-x-2");
  assert.deepEqual(Array.from(trailing.props.children, (child: any) => child.type), ["NativeDraftHeaderActions", "ActionMenu"]);
});
test("the public native header slot works before and after the optional plugin registers, without mounting a widget", async () => {
  const file = new URL("../src/admin/commerce/native-draft-host.tsx", import.meta.url);
  const require = createRequire(file);
  const exports: Record<string, any> = {};
  vm.runInNewContext(ts.transpileModule(await readFile(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require(name: string) {
    if (name === "react") return { ...require(name), useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot() };
    return require(name);
  } });
  assert.equal(exports.useDraftHeaderActionRegistered(), false);
  assert.equal(exports.NativeDraftHeaderActions({ data: { id: "draft_A" } }), null);
  const Action = () => null;
  exports.registerNativeDraftHeaderAction(Action);
  assert.equal(exports.useDraftHeaderActionRegistered(), true);
  const element = exports.NativeDraftHeaderActions({ data: { id: "draft_A", version: 7 } });
  assert.equal(element.type, Action);
  assert.deepEqual(element.props.data, { id: "draft_A", version: 7 });
});
test("both negotiations use the native host while Quotation preserves editable shipping", () => {
  const proposal = adaptCommercialDraftRuntime(source, "/sales-proposals/runtime.tsx", core, true);
  for (const readOnly of [false, true]) {
    const { tree } = detail({ draftId: "proposal_draft", readOnly }, proposal);
    assert.ok(!nodes(tree).some(node => node.type === "ShippingSection"), "Proposal viewing and its native revision editor both defer shipping to checkout");
  }
  const quotation = adaptCommercialDraftRuntime(source, "/quotation/runtime.tsx", core);
  assert.ok(quotation.includes("NativeDraftDetailFrame"));
  for (const readOnly of [false, true]) {
    const { tree } = detail({ draftId: "quotation_draft", readOnly }, quotation, { sales_proposals_enabled: true });
    assert.equal(nodes(tree).some(node => node.type === "ShippingSection"), !readOnly);
    assert.ok(nodes(tree).some(node => node.type === "SummarySection"));
  }
});
