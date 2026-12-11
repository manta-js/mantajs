const replaceOnce = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error("Native draft management boundary changed");
  return source.replace(before, after);
};
/** Keep preparatory drafts editable; negotiated drafts use their own editor. */
export function adaptCoreDraftManagement(source: string) {
  let out = 'import { Navigate as CoreManagedDraftNavigate } from "react-router-dom";\n' + source;
  out = replaceOnce(out, 'const canEditSalesChannel = hasAllPermissions(EDIT_DRAFT_ORDER_SALES_CHANNEL_PERMISSIONS);', 'const canEditSalesChannel = hasAllPermissions(EDIT_DRAFT_ORDER_SALES_CHANNEL_PERMISSIONS) && !order.draft_management?.bound;');
  out = replaceOnce(out, 'const canDelete = hasPermission("order:delete");', 'const canDelete = hasPermission("order:delete") && !order.draft_management?.bound;');
  out = replaceOnce(out, 'var Footer = ({ order }) => {', 'var Footer = ({ order }) => {\n  const canConvertCompanyDraft = usePermissions().hasPermission("order:create") && !order.draft_management?.bound;');
  const footerStart = out.indexOf('var Footer = ({ order }) => {');
  const footerEnd = out.indexOf('// src/admin/routes/draft-orders/[id]/page.tsx', footerStart);
  if (footerStart < 0 || footerEnd < 0) throw Error("Native draft footer changed");
  const footer = out.slice(footerStart, footerEnd);
  out = out.slice(0, footerStart) + replaceOnce(footer, 'return /* @__PURE__ */ jsx("div", {', 'return !canConvertCompanyDraft ? null : /* @__PURE__ */ jsx("div", {') + out.slice(footerEnd);
  out = replaceOnce(out, '\treturn /* @__PURE__ */ jsx(LayoutComposer, {\n\t\twidgetsZonePrefix: "draft_order.details",', '\tif (order.draft_management?.locked) return jsx(CoreManagedDraftNavigate, { to: order.draft_management.path || "/b2b/draft-orders", replace: true });\n\treturn /* @__PURE__ */ jsx(LayoutComposer, {\n\t\twidgetsZonePrefix: "draft_order.details",');
  return out;
}
