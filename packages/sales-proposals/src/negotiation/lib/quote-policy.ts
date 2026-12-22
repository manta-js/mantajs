import { MedusaError } from "@medusajs/framework/utils";
import { conflict } from "./policy";
export const defaultQuoteSettings = {
  merchant_initiated: true,
  customer_initiated: false,
};
export function assertQuoteInitiation(
  settings: typeof defaultQuoteSettings,
  origin: "merchant" | "customer",
) {
  if (!settings[`${origin}_initiated`])
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      `${origin} quote initiation is disabled`,
    );
}
export function quoteExpired(p: any, now = new Date()) {
  return (
    p.status !== "confirmed" &&
    !!p.expires_at &&
    new Date(p.expires_at).getTime() <= now.getTime()
  );
}
export function assertQuoteOpen(p: any, now = new Date()) {
  if (quoteExpired(p, now))
    conflict("This quote has expired; ask the merchant for a new revision");
}
export function rfqItems(cart: any) {
  if (!cart.items?.length || cart.items.length > 200)
    conflict("A quote request requires 1 to 200 items");
  return cart.items.map((item: any) => {
    if (
      !item.variant_id ||
      !Number.isInteger(Number(item.quantity)) ||
      Number(item.quantity) < 1 ||
      Number(item.quantity) > 100000
    )
      conflict(
        "Quote requests require purchasable variants and positive quantities",
      );
    return { variant_id: item.variant_id, quantity: Number(item.quantity) };
  });
}
