type Person = { id?: string; first_name?: string | null; last_name?: string | null; email?: string | null; phone?: string | null };
export type CompanyOrder = {
  email?: string | null;
  customer?: Person | null;
  shipping_address?: Person | null;
  billing_address?: Person | null;
  company?: { id?: string; name?: string | null } | null;
  b2b_context?: { company_id?: string; snapshot?: { company?: { name?: string | null }; contact_email?: string | null; shipping_address?: Person | null } } | null;
};
const text = (value?: string | null) => value?.trim() || undefined;
const name = (person?: Person | null) => [text(person?.first_name), text(person?.last_name)].filter(Boolean).join(" ") || undefined;
/** The native transaction email stays authoritative after an order contact edit. */
export function companyOrderIdentity(order: CompanyOrder) {
  const snapshot = order.b2b_context?.snapshot;
  const id = order.b2b_context?.company_id || order.company?.id;
  const email = text(order.email) || text(snapshot?.contact_email);
  return {
    company: text(snapshot?.company?.name) || text(order.company?.name) || "—",
    companyLink: id ? `/b2b/companies/${encodeURIComponent(id)}` : undefined,
    contactLink: order.customer?.id && email && email.toLowerCase() === text(order.customer.email)?.toLowerCase() ? `/b2b/buyers/${encodeURIComponent(order.customer.id)}` : undefined,
    contactName: (email && email.toLowerCase() === text(order.customer?.email)?.toLowerCase() ? name(order.customer) : undefined) ||
      name(order.shipping_address) || name(snapshot?.shipping_address),
    email,
  };
}
export type CompanyOptionPage = { companies: { id: string; name: string }[]; count: number };
/** Native selects need every option, while the Company API caps each page at100. */
export async function listOrderCompanies(fetchPage: (offset: number) => Promise<CompanyOptionPage>) {
  const options = new Map<string, { value: string; label: string }>();
  let offset = 0;
  while (true) {
    const page = await fetchPage(offset);
    for (const company of page.companies) options.set(company.id, { value: company.id, label: company.name });
    offset += page.companies.length;
    if (options.size < offset) throw Error("Company filter options are incomplete. Reload the page.");
    if (offset >= page.count) return [...options.values()];
    if (!page.companies.length || offset > 100000) throw Error("Company filter options are incomplete. Reload the page.");
  }
}
