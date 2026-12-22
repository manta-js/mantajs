import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

export const optionsSchema = z.object({
  merchant: z.boolean().default(true),
  quote: z.boolean().default(false),
  assistance: z.boolean().default(false),
  merchant_cart: z.boolean().default(false),
  changes: z.boolean().default(false),
});

export function salesOptions(scope: MedusaContainer) {
  const config = scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE);
  const plugin = config.plugins?.find(
    (item) =>
      typeof item === "object" && item.resolve === "@mantajs/sales-proposals",
  );
  return optionsSchema.parse(
    typeof plugin === "object" ? (plugin.options ?? {}) : {},
  );
}
