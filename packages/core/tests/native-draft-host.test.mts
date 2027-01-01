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
test("private drafts keep editable shipping with and without sharing", () => {
  for (const enabled of [false, true]) {
    const { tree } = detail(undefined, output, { sharing_enabled: enabled });
    assert.equal(nodes(tree).some(node => node.type === "ShippingSection"), true);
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
test("private drafts retain conversion even when sharing is enabled", () => {
  const start = output.indexOf("var SummarySection = ({ order }) => {");
  const section = output.slice(start, output.indexOf("var Item$1 =", start));
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  for (const installed of [false, true]) {
   for (const enabled of [false, true]) {
    const tree = vm.runInNewContext(section + `;SummarySection({order:{id:'draft',items:[],currency_code:'usd',draft_management:{sharing_enabled:${enabled}}}})`, {
      jsx, jsxs: jsx, Container: "Container", Heading: "Heading", ActionMenu: "ActionMenu", Plus: "Plus", ReceiptPercent: "ReceiptPercent", Divider: "Divider", Total: "Total", Footer: "Footer", Fragment$1: "Fragment",
      EDIT_DRAFT_ORDER_PERMISSIONS: ["order:update"], EDIT_DRAFT_ORDER_PROMOTIONS_PERMISSIONS: ["order:update"],
      useNativeDraftHost: () => null,
      useDraftFooterActionRegistered: () => installed,
      useTranslation: () => ({ t: (key: string) => key }),
      usePermissions: () => ({ hasPermission: () => true, hasAllPermissions: () => true }),
    });
    assert.equal(nodes(tree).some(node => node.type === "Footer"), true);
   }
  }
});
test("proposal actions occupy the native summary footer after totals and a dashed divider", () => {
  const proposal = adaptCommercialDraftRuntime(source, "/sales-proposals/runtime.tsx", core, true);
  const start = proposal.indexOf("var SummarySection = ({ order }) => {");
  const section = proposal.slice(start, proposal.indexOf("var Item$1 =", start));
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const tree = vm.runInNewContext(section + ";SummarySection({order:{id:'draft',items:[],currency_code:'usd',draft_management:{sharing_enabled:true}}})", {
    jsx, jsxs: jsx, Container: "Container", Heading: "Heading", ActionMenu: "ActionMenu", Plus: "Plus", ReceiptPercent: "ReceiptPercent", Divider: "Divider", Total: "Total", Footer: "Footer", Fragment$1: "Fragment",
    EDIT_DRAFT_ORDER_PERMISSIONS: ["order:update"], EDIT_DRAFT_ORDER_PROMOTIONS_PERMISSIONS: ["order:update"],
    useNativeDraftHost: () => ({ summaryActions: { type: "EditItems" }, summaryAfter: { type: "ProposalActions" } }),
    useTranslation: () => ({ t: (key: string) => key }),
    usePermissions: () => ({ hasPermission: () => false, hasAllPermissions: () => false }),
  });
  const rendered = nodes(tree);
  assert.equal(rendered.filter(node => node.type === "EditItems").length, 1);
  assert.ok(rendered.findIndex(node => node.type === "EditItems") < rendered.findIndex(node => node.type === "Total"));
  assert.match(proposal, /hasOutlet: false/);
  assert.ok(rendered.findIndex(node => node.type === "ProposalActions") > rendered.findIndex(node => node.type === "Total"));
  const footer = rendered.find(node => node.type === "Fragment" && node.props.children?.some((child: any) => child?.type === "Footer"));
  assert.equal(footer.props.children[0].type, "Divider");
  assert.equal(footer.props.children[0].props.variant, "dashed");
  assert.equal(rendered.filter(node => node.type === "Footer").length, 1);
  const shellStart = proposal.indexOf("const Footer = ({ children })");
  const shell = proposal.slice(shellStart, proposal.indexOf("// src/admin/", shellStart));
  const result = vm.runInNewContext(shell + ";Footer({children:'actions'})", {jsx});
  assert.equal(result.props.children,"actions");
  const draft = output.slice(output.indexOf("var Footer = ({ order })"));
  assert.equal(result.props.className, draft.match(/className: "([^"]+)"/)?.[1]);
  assert.ok(!shell.includes("useConvertDraftOrder"));
});
test("sharing and direct conversion share the native summary footer with independent access", () => {
  const start = output.indexOf("var Footer = ({ order }) => {");
  const section = output.slice(start, output.indexOf("// src/admin/", start));
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  for (const bound of [false, true]) for (const enabled of [false, true]) for (const create of [false, true]) {
    const tree = vm.runInNewContext(section + `;Footer({order:{id:'draft', draft_management:{bound:${bound},sharing_enabled:${enabled}}}})`, {
      jsx, jsxs: jsx, NativeDraftFooterActions: "Share", Button: "Convert",
      useTranslation: () => ({ t: (key: string) => key }),
      usePermissions: () => ({ hasPermission: () => create }),
      useSpacePath: () => null, useNavigate: () => null, usePrompt: () => null, useConvertDraftOrder: () => ({}),
    });
    const children = Array.from(tree?.props.children ?? [], (child: any) => child?.type).filter(Boolean);
    assert.deepEqual(children, [...(enabled ? ["Share"] : []), ...(create && !bound ? ["Convert"] : [])]);
  }
});
test("the public native footer slot works before and after the optional plugin registers, without mounting a widget", async () => {
  const file = new URL("../src/admin/commerce/native-draft-host.tsx", import.meta.url);
  const require = createRequire(file);
  const exports: Record<string, any> = {};
  vm.runInNewContext(ts.transpileModule(await readFile(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require(name: string) {
    if (name === "react") return { ...require(name), useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot() };
    return require(name);
  } });
  assert.equal(exports.useDraftFooterActionRegistered(), false);
  assert.equal(exports.NativeDraftFooterActions({ data: { id: "draft_A" } }), null);
  const Action = () => null;
  exports.registerNativeDraftFooterAction(Action);
  assert.equal(exports.useDraftFooterActionRegistered(), true);
  const element = exports.NativeDraftFooterActions({ data: { id: "draft_A", version: 7 } });
  assert.equal(element.type, Action);
  assert.deepEqual(element.props.data, { id: "draft_A", version: 7 });
});
test("the native host allows editing delivery until publication for both origins", () => {
  const proposal = adaptCommercialDraftRuntime(source, "/sales-proposals/runtime.tsx", core, true);
  for (const readOnly of [false, true]) {
    const { tree } = detail({ draftId: "proposal_draft", readOnly }, proposal);
    assert.equal(nodes(tree).some(node => node.type === "ShippingSection"), !readOnly);
  }
  const quotation = adaptCommercialDraftRuntime(source, "/quotation/runtime.tsx", core);
  assert.ok(quotation.includes("NativeDraftDetailFrame"));
  for (const readOnly of [false, true]) {
    const { tree } = detail({ draftId: "quotation_draft", readOnly }, quotation, { sharing_enabled: true });
    assert.equal(nodes(tree).some(node => node.type === "ShippingSection"), !readOnly);
    assert.ok(nodes(tree).some(node => node.type === "SummarySection"));
  }
});

test("converted proposals render published terms through the live native layout without loading a draft", () => {
  const proposal = adaptCommercialDraftRuntime(source, "/sales-proposals/runtime.tsx", core, true);
  const host = { draftId: "order_1", readOnly: true, heading: {type:"ProposalActions"},
    mainAfter: {type:"Messages"}, sidebarAfter: {type:"Versions"} };
  const live = detail(host, proposal);
  const start = proposal.indexOf("var ID = () => {");
  assert.ok(start >= 0);
  const section = proposal.slice(start, proposal.indexOf("// src/admin/", start));
  const terms = { id: "order_1", total: 68, items: [{quantity: 4, unit_price: 17}] };
  const jsx = (type: unknown, props: unknown) => ({type, props});
  const tree = vm.runInNewContext(section + ";ID().props.children", {
    jsx, jsxs: jsx, NativeDraftDetailFrame: "Frame", Fragment$1: "Fragment",
    useCommerceSpace: () => ({ archivedOrder: terms }), useNativeDraftHost: () => host,
    LayoutComposer: Object.assign("Layout", { Entry: "Entry" }),
    GeneralSection: "GeneralSection", SummarySection: "SummarySection",
    MetadataSection: "MetadataSection", JsonViewSection: "JsonViewSection",
    ActivitySection: "ActivitySection", CustomerSection: "CustomerSection",
  });
  assert.equal(tree.props.preferredLayoutId, "core:two-column");
  assert.equal(tree.props.data, terms);
  const types = nodes(tree).map(n => n.type);
  assert.deepEqual(types, nodes(live.tree).map(n => n.type));
  for (const section of ["GeneralSection", "SummarySection", "CustomerSection", "Messages", "Versions"])
    assert.ok(types.includes(section), section);
  assert.equal(nodes(tree).find(n => n.type === "SummarySection").props.order, terms);
});
