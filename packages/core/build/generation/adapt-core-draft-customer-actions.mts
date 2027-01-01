// Core Company drafts keep Company billing and ownership immutable. Only the
// native Customer header is adapted; the shared native source remains intact.
const sectionStart = '// src/admin/components/draft-orders/customer-section.tsx\n'
const headerStart = 'var Header = () => {'
const headerEnd = 'var ID$1 = ({ order }) => {'
function replaceOnce(source: string, before: string, after: string, label: string) {
  if (source.split(before).length !== 2) throw new Error(`Core draft customer ${label} changed; review native source`)
  return source.replace(before, after)
}
export function adaptCoreDraftCustomerActions(source: string) {
  if (source.split(sectionStart).length !== 2) throw new Error('Core draft customer section changed; review native source')
  if (source.split(headerEnd).length !== 2) throw new Error('Core draft customer identity boundary changed; review native source')
  const section = source.indexOf(sectionStart) + sectionStart.length
  const end = source.indexOf(headerEnd, section)
  if (end < section) throw new Error('Core draft customer identity boundary changed; review native source')
  const start = source.indexOf(headerStart, section)
  if (start < section || start >= end || source.slice(section, end).split(headerStart).length !== 2) {
    throw new Error('Core draft customer header boundary changed; review native source')
  }
  let header = source.slice(start, end)
  header = replaceOnce(header, '\tconst canTransfer = hasAllPermissions(TRANSFER_DRAFT_ORDER_PERMISSIONS);\n', '', 'transfer permission')
  header = replaceOnce(header, '(canTransfer || canEdit)', 'canEdit', 'menu permission')
  header = replaceOnce(header, `groups: [...canTransfer ? [{ actions: [{
\t\t\tlabel: t("transferOwnership.label"),
\t\t\tto: "transfer-ownership",
\t\t\ticon: /* @__PURE__ */ jsx(ArrowPath, {})
\t\t}] }] : [], ...canEdit ? [{ actions: [{`, 'groups: [{ actions: [{', 'transfer action')
  header = replaceOnce(header, `}, {
\t\t\tlabel: t("addresses.billingAddress.editHeader"),
\t\t\tto: "billing-address",
\t\t\ticon: /* @__PURE__ */ jsx(CurrencyDollar, {})
\t\t}`, '}', 'billing action')
  header = replaceOnce(header, '}] }] : []] })]', '}] }] })]', 'menu groups')
  if (/canTransfer|TRANSFER_DRAFT_ORDER_PERMISSIONS|transfer-ownership|billing-address/.test(header)) {
    throw new Error('Core draft customer immutable actions remain; review native source')
  }
  return source.slice(0, start) + header + source.slice(end)
}
