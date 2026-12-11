import type { Row } from "./api";

/** Display native Customer identity without using internal IDs as names. */
export function cartContact(cart: Row) {
  const name = [cart.customer?.first_name, cart.customer?.last_name]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter(Boolean)
    .join(" ");
  const email = cart.email || cart.customer?.email || null;
  return { name: name || email || "—", email };
}
