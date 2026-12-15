const once = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error(`Native draft host boundary changed: ${before.slice(0, 80)}`);
  return source.replace(before, after);
};

/** Reviewed insertion points in the pinned Medusa 2.23.1 native draft layout.
 * Applied after the existing native section/hash adapters, in both Core and
 * commercial builds. The B2C extension is deliberately untouched. */
export function adaptNativeDraftHost(source: string, proposalHost = false) {
  let out = source;
  // Only this native module receives the read-only permission projection. The
  // merchant's proposal actions continue using the host's real permissions.
  out = out.replace(/import \{ ([^}]+) \} from "@medusajs\/dashboard\/hooks";/, (_match, names: string) =>
    `import { ${names.replace(/\busePermissions\b/, "usePermissions as nativeDraftPermissions")} } from "@medusajs/dashboard/hooks";`);
  // Commercial builds obtain native hooks through their scoped runtime.
  if (!out.includes("usePermissions as nativeDraftPermissions")) {
    out = once(out, "import { usePermissions, PermissionGuard,", "import { usePermissions as nativeDraftPermissions, PermissionGuard,");
  }
  out = `import { NativeDraftDetailFrame, NativeDraftHeaderActions, useNativeDraftHost } from "@mantajs/core/admin-draft-host";
const usePermissions = () => {
  const permissions = nativeDraftPermissions();
  const readOnly = useNativeDraftHost()?.readOnly;
  const readable = (args) => args.flat(Infinity).every(permission => typeof permission === "string" && permission.endsWith(":read"));
  return { ...permissions,
    hasPermission: (...args) => (!readOnly || readable(args)) && permissions.hasPermission(...args),
    hasAllPermissions: (...args) => (!readOnly || readable(args)) && permissions.hasAllPermissions(...args)
  };
};
` + out;
  out = once(out, "var ID = () => {", "var ID = () => jsx(NativeDraftDetailFrame, { children: jsx(NativeDraftDetail, {}) });\nvar NativeDraftDetail = () => {\n  const draftHost = useNativeDraftHost();");
  const detailStart = out.indexOf("var NativeDraftDetail = () => {");
  const detailEnd = out.indexOf("// src/admin/", detailStart);
  let detail = out.slice(detailStart, detailEnd);
  detail = once(detail, "const { id } = useParams();", "const params = useParams();\n  const id = draftHost?.draftId ?? params.id;");
  detail = once(detail, "jsx(ActiveOrderChange, { orderId: order.id })", "!draftHost?.readOnly && jsx(ActiveOrderChange, { orderId: order.id })");
  detail = once(detail, "jsx(GeneralSection, { order })", "draftHost?.heading ?? jsx(GeneralSection, { order })");
  const shipping = /\s*\/\* @__PURE__ \*\/ jsx\(LayoutComposer.Entry, \{\s*id: "ShippingSection",[\s\S]*?\n\t\t\t\t\}\),/g;
  if ([...detail.matchAll(shipping)].length !== 1) throw Error("Native draft shipping layout boundary changed");
  const showShipping = proposalHost ? "false" : "!draftHost?.readOnly && !order.draft_management?.sales_proposals_enabled";
  detail = detail.replace(shipping, entry => entry.replace("jsx(LayoutComposer.Entry", `${showShipping} && jsx(LayoutComposer.Entry`));
  detail = once(detail, "jsx(SummarySection, { order })\n\t\t\t\t}),", "jsx(SummarySection, { order })\n\t\t\t\t}), draftHost?.summaryAfter,");
  // Negotiation content precedes the native technical sections. Metadata and
  // JSON remain the last main-column sections for both drafts and proposals.
  detail = once(detail, '/* @__PURE__ */ jsx(LayoutComposer.Entry, {\n\t\t\t\t\tid: "MetadataSection",', 'draftHost?.mainAfter, /* @__PURE__ */ jsx(LayoutComposer.Entry, {\n\t\t\t\t\tid: "MetadataSection",');
  detail = once(detail, "})] })", "}), draftHost?.sidebarAfter] })");
  out = out.slice(0, detailStart) + detail + out.slice(detailEnd);
  out = once(out, "(canEditSalesChannel || canDelete) &&", "order.draft_management?.sales_proposals_enabled && jsx(NativeDraftHeaderActions, { data: order }), (canEditSalesChannel || canDelete) &&");
  // The trusted per-draft capability controls both the proposal header and the
  // native conversion footer. Client registration alone cannot change a Core-only draft.
  out = once(out, 'const canConvert = hasPermission("order:update");', 'const canConvert = hasPermission("order:update") && !order.draft_management?.sales_proposals_enabled;');
  return out;
}
