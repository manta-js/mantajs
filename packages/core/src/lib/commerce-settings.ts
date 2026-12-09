import { z } from "@medusajs/framework/zod";
import { MedusaError } from "@medusajs/framework/utils";
import type B2BCoreService from "../modules/b2b-core/service";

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

type CommerceSettingsStore = Pick<
  B2BCoreService,
  "listCommerceSettings" | "createCommerceSettings" | "updateCommerceSettings"
>;

async function storedSetting(svc: CommerceSettingsStore) {
  const [row] = await svc.listCommerceSettings(
    { scope: COMMERCE_SETTINGS_SCOPE },
    { take: 1 },
  );
  return row as { id: string; mode: CommerceMode } | undefined;
}

export async function readCommerceSettings(
  svc: CommerceSettingsStore,
): Promise<CommerceSettings> {
  const row = await storedSetting(svc);
  if (!row) return { mode: DEFAULT_COMMERCE_MODE };
  if (!commerceModes.includes(row.mode))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid stored commerce mode");
  return { mode: row.mode };
}

/** Upsert of the single store row; `previous` feeds the workflow compensation. */
export async function writeCommerceMode(
  svc: CommerceSettingsStore,
  mode: CommerceMode,
) {
  const row = await storedSetting(svc);
  const previous = row ? { id: row.id, mode: row.mode } : undefined;
  if (previous) await svc.updateCommerceSettings({ id: previous.id, mode });
  else
    await svc.createCommerceSettings({ scope: COMMERCE_SETTINGS_SCOPE, mode });
  return { previous, settings: { mode } satisfies CommerceSettings };
}
