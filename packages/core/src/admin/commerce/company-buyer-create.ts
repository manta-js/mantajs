import type { BuyerOnboardingReceipt } from "../lib/company-onboarding";
export type CompanyBuyerInput = { email: string; role?: "admin" | "employee" };
export type CompanyBuyerClient = { fetch: <T>(path: string, options: { method: "POST"; body: CompanyBuyerInput }) => Promise<T> };
/** One invitation command, regardless of account registration. No client-side Guest creation,
 * target identity guessing or fallback grant after an invitation failure. */
export async function createNativeCompanyBuyer(client: CompanyBuyerClient, companyId: string, input: CompanyBuyerInput): Promise<BuyerOnboardingReceipt> {
  if (!companyId?.trim()) throw Error("A Company is required to add its buyer");
  const result = await client.fetch<BuyerOnboardingReceipt>(`/admin/b2b/companies/${encodeURIComponent(companyId)}/buyers/create`, { method: "POST", body: { email: input.email, ...(input.role ? { role: input.role } : {}) } });
  if (result.mode === "invited" && result.invitation?.id) return result;
  throw Error("The Company onboarding response is incomplete");
}
