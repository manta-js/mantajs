export type BuyerProfile = { id?: string | null; first_name?: string | null; last_name?: string | null; email?: string | null };
export type Negotiation = {
  display_id?: number | string | null;
  company_id?: string | null;
  company?: { id?: string | null; name?: string | null } | null;
  company_name?: string | null;
  customer_id?: string | null;
  contact?: string | null;
  email?: string | null;
  customer?: BuyerProfile | null;
  draft_order?: { display_id?: number | string | null; customer_id?: string | null; email?: string | null; shipping_address?: BuyerProfile | null; customer?: BuyerProfile | null } | null;
  id?: string;
};
const text = (value?: string | null) => value?.trim() || undefined;
export const buyerName = (person?: BuyerProfile | null) => [text(person?.first_name), text(person?.last_name)].filter(Boolean).join(" ") || undefined;
export const buyerCustomerId = (row: Negotiation) => text(row.draft_order?.customer_id) || text(row.customer_id);
export function inlineBuyerProfile(row: Negotiation) {
  const id = buyerCustomerId(row);
  return id ? [row.draft_order?.customer, row.customer].find(customer => customer?.id === id) : undefined;
}

/** Buyer is the customer relation, never the delivery recipient or an email match. */
export function negotiationIdentity(row: Negotiation, profile?: BuyerProfile | null) {
  const inline = inlineBuyerProfile(row);
  const id = buyerCustomerId(row);
  const fetched = id && profile?.id === id ? profile : undefined;
  const customer = buyerName(inline) ? inline : fetched || inline;
  const fullName = buyerName(customer);
  const email = text(customer?.email);
  const companyId = row.company?.id || row.company_id;
  const number = row.display_id ?? row.draft_order?.display_id;
  return {
    reference: number !== null && number !== undefined && String(number).trim() ? `#${number}` : "—",
    company: text(row.company?.name) || text(row.company_name) || "—",
    companyLink: companyId ? `/b2b/companies/${encodeURIComponent(companyId)}` : undefined,
    buyerName: fullName || "—",
    contact: fullName || email || "—",
    email: fullName ? email : undefined,
  };
}
