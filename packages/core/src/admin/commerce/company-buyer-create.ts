import type { BuyerOnboardingReceipt } from "../lib/company-onboarding";
export type CompanyBuyerInput = { email: string; first_name?: string; last_name?: string; phone?: string };
export type CompanyBuyerClient = { fetch: <T>(path: string, options: { method: "POST"; body: CompanyBuyerInput }) => Promise<T> };
/** One conditional Company onboarding command. No client-side Guest creation,
 * target identity guessing or fallback grant after an invitation failure. */
export async function createNativeCompanyBuyer(client: CompanyBuyerClient, companyId: string, input: CompanyBuyerInput): Promise<BuyerOnboardingReceipt> {
  if (!companyId?.trim()) throw Error("A Company is required to add its buyer");
  const result = await client.fetch<BuyerOnboardingReceipt>(`/admin/b2b/companies/${encodeURIComponent(companyId)}/buyers/create`, { method: "POST", body: { email: input.email } });
  if (result.mode === "granted" && result.buyer?.customer_id && result.customer?.has_account) return result;
  if (result.mode === "invited" && result.invitation?.id) return result;
  throw Error("The Company onboarding response is incomplete");
}
