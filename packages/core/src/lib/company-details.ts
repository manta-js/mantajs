import { z } from "@medusajs/framework/zod";
import { MedusaError } from "@medusajs/framework/utils";

const text = z.string().trim().max(200);
const required = text.min(1);
const billing = z.object({
  first_name: text,
  last_name: text,
  company: text,
  address_1: required,
  address_2: text.nullable(),
  city: required,
  postal_code: required,
  country_code: z.string().trim().regex(/^[a-z]{2}$/),
  province: text.nullable(),
  phone: text.nullable(),
}).strict();
const nonEmpty = (patch: object) => Object.keys(patch).length > 0;
export const companyDetailsInput = z.object({
  name: required.optional(),
  billing_address: billing.partial().refine(nonEmpty, "Supply billing details").optional(),
}).strict().refine(nonEmpty, "Supply a name or billing details");
export type CompanyDetailsInput = z.infer<typeof companyDetailsInput>;

export function newCompanyBilling(name: string, patch: NonNullable<CompanyDetailsInput["billing_address"]>) {
  const result = billing.partial({ first_name: true, last_name: true, company: true,
    address_2: true, province: true, phone: true }).safeParse(patch);
  if (!result.success) throw new MedusaError(MedusaError.Types.INVALID_DATA,
    "The first billing address needs address_1, city, postal_code and country_code");
  return { label: "Billing", company: name, ...result.data };
}

/** Public Company identity, without merchant metadata, admission records or relations. */
export function storeCompanyIdentity(company: {
  id: string; name: string; currency_code: string; status: string;
}) {
  const { id, name, currency_code, status } = company;
  return { id, name, currency_code, status };
}

export function storeBillingDetails(address: Record<string, unknown> | null) {
  if (!address) return null;
  const { id, company_id, kind, label, first_name, last_name, company, address_1,
    address_2, city, postal_code, country_code, province, phone } = address;
  return { id, company_id, kind, label, first_name, last_name, company, address_1,
    address_2, city, postal_code, country_code, province, phone };
}
