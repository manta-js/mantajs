import { submitStoreAdmission } from "./admission-api";
import { z } from "@medusajs/framework/zod";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules, MedusaError } from "@medusajs/framework/utils";
import { body } from "./admin";
export const companyRegistrationSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    currency_code: z.string().regex(/^[a-z]{3}$/),
    billing_address: z
      .object({
        first_name: z.string().max(100).default(""),
        last_name: z.string().max(100).default(""),
        address_1: z.string().trim().min(1).max(200),
        address_2: z.string().max(200).optional(),
        city: z.string().trim().min(1).max(100),
        postal_code: z.string().trim().min(1).max(30),
        country_code: z.string().regex(/^[a-z]{2}$/),
        province: z.string().max(100).optional(),
        phone: z.string().max(50).optional(),
      })
      .strict(),
  })
  .strict();
export async function registerCompany(req: MedusaRequest, res: MedusaResponse) {
  const auth = (req as any).auth_context;
  const actor = auth?.actor_id;
  if (!actor || auth.actor_type !== "customer")
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Sign in to register a company",
    );
  const input = body(companyRegistrationSchema, req);
  const customer = await req.scope
    .resolve(Modules.CUSTOMER)
    .retrieveCustomer(actor);
  if (!customer?.email)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Customer not available",
    );
  return submitStoreAdmission(req, res, {
    legal_name: input.name,
    country_code: input.billing_address.country_code,
    currency_code: input.currency_code,
    contact: { first_name: customer.first_name || input.billing_address.first_name || "Contact", last_name: customer.last_name || input.billing_address.last_name || "Contact", email: customer.email, phone: input.billing_address.phone },
    billing_address: { address_1: input.billing_address.address_1, address_2: input.billing_address.address_2, city: input.billing_address.city, postal_code: input.billing_address.postal_code, country_code: input.billing_address.country_code, province: input.billing_address.province },
  }, actor);
}
