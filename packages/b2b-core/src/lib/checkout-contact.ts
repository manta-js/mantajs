import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

export const checkoutEmail = z.string().trim().email();
export const checkoutShippingAddress = z
  .object({
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    company: z.string().optional(),
    address_1: z.string().trim().min(1).optional(),
    address_2: z.string().nullable().optional(),
    city: z.string().trim().min(1).optional(),
    postal_code: z.string().trim().min(1).optional(),
    country_code: z
      .string()
      .regex(/^[a-z]{2}$/)
      .optional(),
    province: z.string().nullable().optional(),
    phone: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide delivery changes");

export const checkoutUpdateSchema = z
  .object({
    address_id: z.string().min(1).max(100).optional(),
    email: checkoutEmail.optional(),
    shipping_address: checkoutShippingAddress.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide checkout changes");

/** Transaction contact is explicit; never infer it from the current actor. */
export function assertCheckoutContact(value: {
  email?: unknown;
  shipping_address?: { phone?: unknown } | null;
}) {
  if (!checkoutEmail.safeParse(value.email).success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A valid checkout email is required",
    );
  const phone = value.shipping_address?.phone;
  if (typeof phone !== "string" || !phone.trim())
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A delivery phone is required",
    );
}
