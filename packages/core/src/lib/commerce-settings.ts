import { z } from "@medusajs/framework/zod";
import { MedusaError } from "@medusajs/framework/utils";

/**
 * Store-wide commerce policy and Admin presentation. "b2b_only" closes native
 * personal commerce while preserving identity/admission bootstrap. Company
 * authentication, Buyer permissions and resource segmentation always apply.
 */
export const commerceModes = ["mixed", "b2b_only"] as const;
export type CommerceMode = (typeof commerceModes)[number];
export type CommerceSettings = { mode: CommerceMode };

export const COMMERCE_SETTINGS_SCOPE = "store";
export const DEFAULT_COMMERCE_MODE: CommerceMode = "mixed";

export const commerceSettingsBody = z
  .object({ mode: z.enum(commerceModes) })
  .strict();

type CommerceSettingsStore = { readonly commerce?: Readonly<{ mode: CommerceMode }> };

/** Read only the validated options of this Core instance. Legacy rows remain for export. */
export async function readCommerceSettings(svc: CommerceSettingsStore): Promise<CommerceSettings> {
  const mode = svc.commerce?.mode;
  if (!mode || !commerceModes.includes(mode))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Core commerce.mode must be b2b_only or mixed");
  return { mode };
}

export function configurationManagedInCode(): never {
  throw new MedusaError(MedusaError.Types.CONFLICT, "configuration_managed_in_code", "configuration_managed_in_code");
}

/** Compatibility entry point: composition can only change by configuring Core. */
export async function writeCommerceMode(_svc: unknown, _mode: CommerceMode): Promise<never> {
  return configurationManagedInCode();
}
