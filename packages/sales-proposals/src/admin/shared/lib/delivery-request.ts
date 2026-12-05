import { api } from "./api";

// Keep an ambiguous attempt across a route remount. Session storage also
// preserves it across reload; unavailable browser storage falls back to memory.
const attempts = new Map<string, string>();
function storage() {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}
export async function requestEmailDelivery(path: string, revision: number) {
  const scope = `manta:offer-email:${path}:${revision}`;
  const store = storage();
  let key = attempts.get(scope);
  try {
    key ||= store?.getItem(scope) || undefined;
  } catch {
    /* Memory fallback. */
  }
  key ||= globalThis.crypto.randomUUID();
  attempts.set(scope, key);
  try {
    store?.setItem(scope, key);
  } catch {
    /* Memory fallback. */
  }
  // Never rotate on network/JSON/HTTP errors: the backend may have committed.
  const result = await api(
    path,
    "POST",
    { revision, channel: "email" },
    {
      "Idempotency-Key": key,
    },
  );
  attempts.delete(scope);
  try {
    store?.removeItem(scope);
  } catch {
    /* Memory fallback. */
  }
  return result;
}
