import { fetchAdminResponse } from "./client";
export type TransferAttempt = {
  key: string;
  companyId: string;
  body: {
    cart_id: string;
    intent: "prepared_order";
    expected_fingerprint: string;
    justification: string;
    customer_id?: string;
  };
  transferId?: string;
};
export const transferStorageKey = (companyId: string, cartId: string) =>
  `b2b:prepared-draft:${encodeURIComponent(companyId)}:${encodeURIComponent(cartId)}`;

/** Persist the exact key and body before the first POST. An interrupted UI replays them unchanged. */
export function saveTransferAttempt(
  storage: Pick<Storage, "setItem">,
  attempt: TransferAttempt,
) {
  storage.setItem(
    transferStorageKey(attempt.companyId, attempt.body.cart_id),
    JSON.stringify(attempt),
  );
}
export function loadTransferAttempt(
  storage: Pick<Storage, "getItem">,
  companyId: string,
  cartId: string,
): TransferAttempt | null {
  const raw = storage.getItem(transferStorageKey(companyId, cartId));
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (
    value.companyId !== companyId ||
    value.body?.cart_id !== cartId ||
    value.body?.intent !== "prepared_order" ||
    typeof value.key !== "string"
  )
    throw new Error("Stored transfer does not match this cart");
  return value;
}
export async function submitTransferAttempt(attempt: TransferAttempt) {
  const base = `/admin/b2b/companies/${encodeURIComponent(attempt.companyId)}/cart-transfers`;
  const response = await fetchAdminResponse(
    attempt.transferId
      ? `${base}/${encodeURIComponent(attempt.transferId)}`
      : base,
    {
      credentials: "include",
      ...(attempt.transferId
        ? {}
        : {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": attempt.key,
            },
            body: JSON.stringify(attempt.body),
          }),
    },
  );
  const data = await response.json();
  if (!response.ok && !data.transfer)
    throw new Error(data.message || `Transfer failed (${response.status})`);
  return data as Record<string, any>;
}
