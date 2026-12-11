import { MedusaError } from "@medusajs/framework/utils";

/** Durable ownership of a native credit line requiring checkout settlement. */
export const CHECKOUT_CREDIT_OWNER_KEY = "manta_checkout_extension";
export type CheckoutCreditOwner = { schema_version: 1; extension_id: string };
export type CheckoutCreditOwnerMetadata = { manta_checkout_extension: CheckoutCreditOwner };
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
function fail(): never {
  throw new MedusaError(MedusaError.Types.NOT_ALLOWED,
    "A cart credit contributor is unavailable or invalid. Restore its checkout extension or remove the selected credit before completing checkout.");
}
export function checkoutCreditOwnerMetadata(extensionId: string): CheckoutCreditOwnerMetadata {
  if (typeof extensionId !== "string" || !extensionId.trim() || extensionId !== extensionId.trim()) fail();
  return { manta_checkout_extension: { schema_version: 1, extension_id: extensionId } };
}

/** Run for Company carts before native order writes, even with no registry hooks.
 * Unmarked native lines are untouched. Feature toggles never suppress settlement
 * of previously selected credit; ownership requires the lifecycle, not its flag.
 */
export function assertCheckoutCreditOwners(
  lines: readonly { metadata?: unknown; deleted_at?: unknown }[] | null | undefined,
  registry: unknown,
): void {
  for (const line of lines ?? []) {
    if (line.deleted_at || !record(line.metadata) || !Object.hasOwn(line.metadata, CHECKOUT_CREDIT_OWNER_KEY)) continue;
    const owner = line.metadata[CHECKOUT_CREDIT_OWNER_KEY];
    if (!record(owner) || owner.schema_version !== 1 ||
      typeof owner.extension_id !== "string" || !owner.extension_id.trim() ||
      owner.extension_id !== owner.extension_id.trim() ||
      Object.keys(owner).some(key => key !== "schema_version" && key !== "extension_id")) fail();
    if (!record(registry) || typeof registry.list !== "function") fail();
    const extensions = registry.list();
    const extension = Array.isArray(extensions)
      ? extensions.find(candidate => record(candidate) && candidate.id === owner.extension_id)
      : undefined;
    if (!record(extension) || ["prepareCheckout", "completeCheckout", "compensateCheckout"]
      .some(callback => typeof extension[callback] !== "function")) fail();
  }
}
