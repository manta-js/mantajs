import { z } from "@medusajs/framework/zod";
import type B2BCoreService from "../modules/b2b-core/service";

/**
 * Store-wide Admin presentation: "mixed" shows B2C and B2B sections,
 * "b2b_only" a single B2B menu. It never changes checkout rights nor the
 * server segmentation of native and B2B routes.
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
  return { mode: (await storedSetting(svc))?.mode ?? DEFAULT_COMMERCE_MODE };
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
