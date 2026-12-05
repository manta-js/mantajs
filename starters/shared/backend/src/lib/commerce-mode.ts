const modes = ["mixed", "b2b_only"] as const;
export type StarterCommerceMode = (typeof modes)[number];

/** Initial Admin commerce mode of a starter; the merchant may switch it later in Settings > Commerce. */
export function initialCommerceMode(profile: {
  id: string;
  commerce_mode?: string;
}): StarterCommerceMode {
  const mode = profile.commerce_mode as StarterCommerceMode;
  if (!modes.includes(mode))
    throw new Error(`Starter ${profile.id} needs a valid commerce_mode`);
  return mode;
}
