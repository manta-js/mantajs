import type { Row } from "./api";

/** A list identifies the Buyer by name, never by email or an internal ID. */
export function cartBuyerName(cart: Row) {
  return [cart.customer?.first_name, cart.customer?.last_name]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter(Boolean)
    .join(" ") || "—";
}

/** Details may show the email when a historical Buyer has no recorded name. */
export function cartContact(cart: Row) {
  const name = cartBuyerName(cart);
  const email = cart.email || cart.customer?.email || null;
  return { name: name !== "—" ? name : email || "—", email };
}
