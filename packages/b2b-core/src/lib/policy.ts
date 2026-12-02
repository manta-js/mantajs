import { MedusaError } from "@medusajs/framework/utils";
type Company = { id: string; status: string };
type Buyer = { company_id: string; customer_id: string; active: boolean };
export function isReservedInput(input: unknown): boolean {
  if (!input || typeof input !== "object") return false;
  return Object.entries(input).some(
    ([key, value]) =>
      key.startsWith("b2b_") ||
      key === "b2b" ||
      key === "company_id" ||
      key === "customer_id" ||
      isReservedInput(value),
  );
}
export function hasBuyerAccess(
  company: Company,
  buyers: Buyer[],
  customerId: string,
): boolean {
  return (
    company.status === "active" &&
    buyers.some(
      (b) =>
        b.company_id === company.id && b.customer_id === customerId && b.active,
    )
  );
}
export function assertCompanyResource(
  companyId: string,
  resource: { company_id: string } | null | undefined,
): void {
  if (!resource || resource.company_id !== companyId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Resource not available in this company",
    );
}

export function normalizeStorePath(originalUrl: string): string {
  try {
    return (
      originalUrl
        .split("?")[0]
        .split("/")
        .map((segment) => decodeURIComponent(segment))
        .join("/")
        .replace(/\/+$/, "") || "/"
    );
  } catch {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid URL encoding",
    );
  }
}
