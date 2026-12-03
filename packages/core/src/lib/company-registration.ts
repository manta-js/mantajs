import { z } from "@medusajs/framework/zod";
import { randomUUID } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules, MedusaError } from "@medusajs/framework/utils";
import { body } from "./admin";
import { registerCompanyWorkflow } from "../workflows/company-registration";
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
  const actor = (req as any).auth_context?.actor_id;
  if (!actor)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Sign in to register a company",
    );
  const input = body(companyRegistrationSchema, req);
  const customer = await req.scope
    .resolve(Modules.CUSTOMER)
    .retrieveCustomer(actor);
  if (!customer)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Customer not available",
    );
  const { result } = await registerCompanyWorkflow(req.scope).run({
    input: { ...input, customer_id: actor, slug: `company-${randomUUID()}` },
  });
  return res.status(201).json({ company: result });
}
