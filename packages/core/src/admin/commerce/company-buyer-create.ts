export type CompanyBuyerInput = { email: string; first_name?: string; last_name?: string; phone?: string };
export type CompanyBuyerClient = { fetch: <T>(path: string, options: { method: "POST"; body: CompanyBuyerInput }) => Promise<T> };
/** Exactly one existing compensatable Company-buyer command; never create then attach. */
export async function createNativeCompanyBuyer(client: CompanyBuyerClient, companyId: string, input: CompanyBuyerInput) {
  if (!companyId?.trim()) throw Error("A Company is required to create its buyer");
  const body: CompanyBuyerInput = {
    email: input.email,
    ...(input.first_name ? { first_name: input.first_name } : {}),
    ...(input.last_name ? { last_name: input.last_name } : {}),
    ...(input.phone ? { phone: input.phone } : {}),
  };
  const result = await client.fetch<{ buyer: { customer_id: string } }>(`/admin/b2b/companies/${encodeURIComponent(companyId)}/buyers/create`, { method: "POST", body });
  if (!result.buyer?.customer_id) throw Error("The Buyer response has no Customer identity");
  return { customer: { id: result.buyer.customer_id, email: input.email.trim().toLowerCase() } };
}
