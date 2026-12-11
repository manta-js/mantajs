type Person = { first_name?: string | null; last_name?: string | null; email?: string | null };
type Negotiation = {
  display_id?: number | string | null;
  company_id?: string | null;
  company?: { id?: string | null; name?: string | null } | null;
  company_name?: string | null;
  contact?: string | null;
  email?: string | null;
  customer?: Person | null;
  draft_order?: { display_id?: number | string | null; email?: string | null; shipping_address?: Person | null; customer?: Person | null } | null;
  id?: string;
};
const text = (value?: string | null) => value?.trim() || undefined;
const name = (person?: Person | null) => [text(person?.first_name), text(person?.last_name)].filter(Boolean).join(" ") || undefined;

/** Keep native draft numbering and transaction contact identity; IDs are only link targets. */
export function negotiationIdentity(row: Negotiation) {
  const draft = row.draft_order;
  const email = text(draft?.email) || text(row.contact) || text(row.email) || text(row.customer?.email);
  const customer = draft?.customer || row.customer;
  const contactName = (email && email.toLowerCase() === text(customer?.email)?.toLowerCase() ? name(customer) : undefined) || name(draft?.shipping_address);
  const companyId = row.company?.id || row.company_id;
  const number = row.display_id ?? draft?.display_id;
  return {
    reference: number !== null && number !== undefined && String(number).trim() ? `#${number}` : "—",
    company: text(row.company?.name) || text(row.company_name) || "—",
    companyLink: companyId ? `/b2b/companies/${encodeURIComponent(companyId)}` : undefined,
    contact: contactName || email || "—",
    email: contactName ? email : undefined,
  };
}
