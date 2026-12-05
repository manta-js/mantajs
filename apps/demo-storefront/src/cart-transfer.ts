type Data = Record<string, any>;
export type TransferRequest = (
  path: string,
  method?: string,
  body?: Data,
  version?: number,
  headers?: Record<string, string>,
) => Promise<Data>;
type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Attempt = { key: string; fingerprint: string; transferId?: string };

/** Detach only the source pointer; another tab/action may already have selected a new Cart. */
export function clearTransferredCart(
  pointers: Record<string, string>, companyId: string, sourceId: string,
): boolean {
  if (pointers[companyId] !== sourceId) return false;
  delete pointers[companyId];
  return true;
}

/** Persist the key before POST. A network failure or reload retries the same operation,
 * without asking for a new fingerprint after the server has already held the source. */
export async function transferCurrentCart(input: {
  companyId: string;
  cartId: string;
  request: TransferRequest;
  storage: StoragePort;
  newKey: () => string;
}): Promise<Data> {
  const { companyId, cartId, request, storage } = input;
  const base = `/store/b2b/companies/${encodeURIComponent(companyId)}`;
  const storageKey = `b2b-transfer:${companyId}:${cartId}`;
  let attempt: Attempt | undefined;
  const stored = storage.getItem(storageKey);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (typeof parsed.key === "string" && /^[A-Za-z0-9_.:-]{16,128}$/.test(parsed.key)
        && typeof parsed.fingerprint === "string" && /^[a-f0-9]{64}$/.test(parsed.fingerprint)
        && (parsed.transferId === undefined || typeof parsed.transferId === "string"))
        attempt = parsed;
    } catch { /* Invalid local data cannot authorize any server action. */ }
  }
  if (!attempt) {
    const preview = await request(`${base}/carts/${encodeURIComponent(cartId)}/transfer-preview`);
    if (!preview.eligible)
      throw new Error("Ce panier ne peut pas être transféré. Actualisez-le et vérifiez ses adresses et son paiement.");
    attempt = { key: input.newKey(), fingerprint: preview.fingerprint };
    storage.setItem(storageKey, JSON.stringify(attempt));
  }
  let result: Data;
  try {
    result = attempt.transferId
      ? await request(`${base}/cart-transfers/${encodeURIComponent(attempt.transferId)}`)
      : await request(`${base}/cart-transfers`, "POST", {
        cart_id: cartId, intent: "quote", expected_fingerprint: attempt.fingerprint,
      }, undefined, { "Idempotency-Key": attempt.key });
  } catch (error) {
    const data = (error as { data?: Data }).data;
    if (data?.source_cart?.id === cartId && data.source_cart.purchase_state === "open"
      || data?.code === "cart_fingerprint_mismatch") storage.removeItem(storageKey);
    throw error;
  }
  if (result.transfer?.id) {
    attempt.transferId = result.transfer.id;
    storage.setItem(storageKey, JSON.stringify(attempt));
  }
  if (result.transfer?.status === "completed") {
    if (result.source_cart?.id !== cartId
      || result.source_cart.purchase_state !== "transferred"
      || result.cart_pointer?.action !== "compare_and_clear"
      || result.cart_pointer.cart_id !== cartId)
      throw new Error("Le transfert doit être vérifié avant de détacher le panier.");
    storage.removeItem(storageKey);
  }
  return result;
}
