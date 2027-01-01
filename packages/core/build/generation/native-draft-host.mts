const once = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error(`Native draft host boundary changed: ${before.slice(0, 80)}`);
  return source.replace(before, after);
};

/** Reviewed insertion points in the pinned Medusa 2.25.9 native draft layout.
 * Applied after the existing native section/hash adapters, in both Core and
 * commercial builds. The B2C extension is deliberately untouched. */
export function adaptNativeDraftHost(source: string, proposalHost = false, quotationHost = false) {
  let out = source;
  const commercialHost = proposalHost || quotationHost;
  // Only this native module receives the read-only permission projection. The
  // merchant's proposal actions continue using the host's real permissions.
  out = out.replace(/import \{ ([^}]+) \} from "@medusajs\/dashboard\/hooks";/, (_match, names: string) =>
    `import { ${names.replace(/\busePermissions\b/, "usePermissions as nativeDraftPermissions")} } from "@medusajs/dashboard/hooks";`);
  // Commercial builds obtain native hooks through their scoped runtime.
  if (!out.includes("usePermissions as nativeDraftPermissions")) {
    out = once(out, "import { usePermissions, PermissionGuard,", "import { usePermissions as nativeDraftPermissions, PermissionGuard,");
  }
  out = `import { NativeDraftDetailFrame, NativeDraftFooterActions, useNativeDraftHost } from "@mantajs/core/admin-draft-host";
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
  const showShipping = "!draftHost?.readOnly";
  detail = detail.replace(shipping, entry => entry.replace("jsx(LayoutComposer.Entry", `${showShipping} && jsx(LayoutComposer.Entry`));
  // Negotiation content precedes the native technical sections. Metadata and
  // JSON remain the last main-column sections for both drafts and proposals.
  detail = once(detail, '/* @__PURE__ */ jsx(LayoutComposer.Entry, {\n\t\t\t\t\tid: "MetadataSection",', 'draftHost?.mainAfter, /* @__PURE__ */ jsx(LayoutComposer.Entry, {\n\t\t\t\t\tid: "MetadataSection",');
  detail = once(detail, "})] })", "}), draftHost?.sidebarAfter] })");
  if (proposalHost) {
    // The converted draft can no longer be fetched. Render its immutable
    // publication through the very same layout, without mounting draft hooks.
    out = once(out, "var ID = () => jsx(NativeDraftDetailFrame, { children: jsx(NativeDraftDetail, {}) });", `var ID = () => {
      const { archivedOrder } = useCommerceSpace();
      const host = useNativeDraftHost();
      return jsx(NativeDraftDetailFrame, { children: archivedOrder && host?.readOnly
        ? NativeDraftLayout(archivedOrder, [], host)
        : jsx(NativeDraftDetail, {}) });
    };`);
    detail = once(detail, "draftHost?.heading ?? jsx(GeneralSection, { order })", "jsx(GeneralSection, { order })");
    detail = once(detail, "return /* @__PURE__ */ jsx(LayoutComposer, {", `return NativeDraftLayout(order, order_changes, draftHost);
    };
    function NativeDraftLayout(order, order_changes, draftHost) {
      return jsx(LayoutComposer, { hasOutlet: false,`);
  }
  const start = out.indexOf("var NativeDraftDetail = () => {");
  out = out.slice(0, start) + detail + out.slice(out.indexOf("// src/admin/", start));
  const generalStart = out.indexOf("var GeneralSection = ({ order }) => {");
  const generalEnd = out.indexOf("// src/admin/", generalStart);
  let general = out.slice(generalStart, generalEnd);
  if (proposalHost) {
    general = once(general, "})] }), (canEditSalesChannel || canDelete) &&", '})] }), jsxs("div", { className: "flex items-center gap-x-2", children: [host?.heading, (canEditSalesChannel || canDelete) &&');
    general = once(general, "}] : []] }] })]\n\t});", "}] : []] }] })] })]\n\t});");
    general = once(general, 'className: "flex items-center justify-between gap-4"', 'className: "flex flex-wrap items-center justify-between gap-4"');
    general = once(general, "var GeneralSection = ({ order }) => {", `var GeneralSection = ({ order }) => {
      const host = useNativeDraftHost();`);
    general = once(general, 't("draftOrders.header", { displayId: order.display_id })', '[t("b2b.negotiations.salesProposal", "Sales proposal"), " #", order.display_id]');
    general = once(general, 'children: t("orders.onDateFromSalesChannel", {', 'children: !order.sales_channel?.name ? getFullDate({ date: order.created_at, includeTime: true }) : t("orders.onDateFromSalesChannel", {');
  }
  out = out.slice(0, generalStart) + general + out.slice(generalEnd);
  if (proposalHost) {
    // Saving or dismissing the modal returns to the proposal that owns it.
    for (const editor of ["Items", "Promotions"]) {
      const start = out.indexOf(`var ${editor} = () => {`);
      const end = out.indexOf("onClose: onCancel,", start) + "onClose: onCancel,".length;
      const section = once(out.slice(start, end), "const { id } = useParams();",
        'const { draftId: id } = useCommerceSpace();\n  const proposalPath = useSpacePath()("/draft-orders");');
      out = out.slice(0, start) + once(section, "onClose: onCancel,", "prev: proposalPath, onClose: onCancel,") + out.slice(end);
    }
    out = once(out, 't("draftOrders.items.description")', 't("mantaDraft.editTheItemsInThisProposal", "Edit the items in this proposal")');
    // Keep Draft's own activity in its editor. Read-only proposals provide a
    // single commercial timeline using the very same list and disclosure.
    out = once(out, 'children: /* @__PURE__ */ jsx(ActivitySection, {',
      'children: draftHost?.readOnly ? null : /* @__PURE__ */ jsx(ActivitySection, {');
    out = once(out, 'item.content && renderContent(item.content)', 'item.body ?? (item.content && renderContent(item.content))');
    out += `
export function NativeProposalActivity({ activities, children }) {
  const { t } = useDraftAmountLabels();
  const items = activities.map(({ title, timestamp, children: body }) => ({ label: title, timestamp, body }));
  return jsxs(Container, {
    className: "overflow-hidden p-0",
    children: [
      jsxs("div", {
        className: "flex flex-wrap items-center justify-between gap-2 px-6 py-4",
        children: [jsx(Heading, { level: "h2", children: t("orders.activity.header", "Activity") }), children]
      }),
      jsx(ActivityItemList, { items })
    ]
  });
}
`;
  }
  // Proposal conversion uses the same native summary footer surface rather
  // than introducing a separate card or an action in the heading.
  out = once(out, "var SummarySection = ({ order }) => {", "var SummarySection = ({ order }) => {\n  const draftHost = useNativeDraftHost();");
  if (proposalHost) {
    out = once(out, '(canEditItems || canEditPromotions) &&', 'draftHost?.summaryActions || (canEditItems || canEditPromotions) &&');
    out = once(out, 'canConvert && /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx(Divider, { variant: "dashed" }), /* @__PURE__ */ jsx(Footer, { order })]',
      'draftHost?.summaryAfter && jsxs(Fragment$1, { children: [jsx(Divider, { variant: "dashed" }), jsx(Footer, { children: draftHost.summaryAfter })]');
  }
  // Apply the same responsive treatment to the native shell in both builds.
  const footerStart = out.indexOf(commercialHost ? "const Footer = ({ children })" : "var Footer = ({ order })");
  const footerEnd = out.indexOf("// src/admin/", footerStart);
  const nativeFooter = once(out.slice(footerStart, footerEnd),
    "flex items-center justify-end gap-x-2", "flex flex-wrap items-center justify-end gap-2");
  out = out.slice(0, footerStart) + nativeFooter + out.slice(footerEnd);
  // The native zero is a subtotal, not a promise of free delivery.
  out = 'import { useTranslation as useDraftAmountLabels } from "react-i18next";\n' + out;
  out = once(out, "shippingSubtotal: order.shipping_subtotal,", "shippingSubtotal: order.shipping_subtotal, pendingDelivery: !order.shipping_address || !order.shipping_methods?.length, pendingTax: !order.shipping_address,");
  out = once(out, "var Total = ({ total, discountTotal, shippingSubtotal, taxTotal, currencyCode, promotions, itemSubTotal, itemCount }) => {", `var Total = ({ total, discountTotal, shippingSubtotal, taxTotal, currencyCode, promotions, itemSubTotal, itemCount, pendingDelivery, pendingTax }) => {
    const { t: amountLabel } = useDraftAmountLabels();
    const pending = amountLabel("b2b.drafts.create.pending", "Calculated at checkout");`);
  out = once(out, "children: getLocaleAmount(shippingSubtotal, currencyCode)", "children: pendingDelivery ? pending : getLocaleAmount(shippingSubtotal, currencyCode)");
  out = once(out, "children: taxTotal > 0 ?", "children: pendingTax ? pending : taxTotal > 0 ?");
  out = once(out, 'children: t("draftOrders.total")', 'children: pendingDelivery ? amountLabel("b2b.drafts.create.estimate", "Estimated total") : t("draftOrders.total")');
  // Bound preparatory drafts can still be shared, but never converted directly.
  out = once(out, 'const canConvert = hasPermission("order:update");', commercialHost ? 'const canConvert = false;' :
    'const canConvert = hasPermission("order:update") && !order.draft_management?.locked && (!order.draft_management?.bound || order.draft_management?.sharing_enabled);');
  if (!commercialHost) {
    const start = out.indexOf("var Footer = ({ order }) => {");
    const end = out.indexOf("// src/admin/", start);
    let footer = out.slice(start, end);
    footer = once(footer, 'return !canConvertCompanyDraft ? null : /* @__PURE__ */ jsx("div", {',
      `const canShare = order.draft_management?.sharing_enabled && !order.draft_management?.locked;
    return !canConvertCompanyDraft && !canShare ? null : jsxs("div", {`);
    footer = once(footer, 'children: /* @__PURE__ */ jsx(Button, {',
      'children: [canShare && jsx(NativeDraftFooterActions, { data: order }), canConvertCompanyDraft && jsx(Button, {');
    footer = once(footer, 'onClick: handleConvert,\n\t\t\tchildren: t("draftOrders.convertToOrder")\n\t\t})',
      'onClick: handleConvert,\n\t\t\tchildren: t("draftOrders.convertToOrder")\n\t\t})]');
    out = out.slice(0, start) + footer + out.slice(end);
  }
  return out;
}
