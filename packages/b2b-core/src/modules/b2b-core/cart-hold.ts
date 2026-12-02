import { MedusaError } from "@medusajs/framework/utils";

/** Stored hold lifecycle. `committed` is terminal. */
export type CartHoldState = "pending" | "committed" | "released";
/** Server-authoritative purchase state of a Cart, derived from its hold. */
export type CartPurchaseState = "open" | "held" | "transferred";

/** Module and reference that own a hold; only this pair may commit or release it. */
export type CartHoldHolder = { holder_module: string; holder_ref: string };
export type HoldCartInput = CartHoldHolder & {
  cart_id: string;
  company_id: string;
};
export type CartHoldTransitionInput = CartHoldHolder & { cart_id: string };

export type CartHoldDTO = CartHoldHolder & {
  id: string;
  cart_id: string;
  company_id: string;
  state: CartHoldState;
  held_at: Date;
  committed_at: Date | null;
  released_at: Date | null;
};
/** `created` is true when this call placed the pending hold (new row or reuse of a released one). */
export type HoldCartResult = { hold: CartHoldDTO; created: boolean };
/** Server-side read model. Holder fields are internal: never expose them to Store clients. */
export type CartPurchaseStateDTO = {
  cart_id: string;
  state: CartPurchaseState;
  company_id: string | null;
  holder_module: string | null;
  holder_ref: string | null;
};

export const CART_HELD = "cart_held";
export const CART_TRANSFERRED = "cart_transferred";
export const CART_HOLD_RELEASED = "cart_hold_released";

export function cartPurchaseState(
  hold: { state: CartHoldState } | null | undefined,
): CartPurchaseState {
  if (hold?.state === "pending") return "held";
  if (hold?.state === "committed") return "transferred";
  return "open";
}

/** 409 with a stable code; `open` never conflicts. */
export function assertPurchaseOpen(state: CartPurchaseState): void {
  if (state === "held")
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Cart is held for another purchase path",
      CART_HELD,
    );
  if (state === "transferred")
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Cart was transferred and can no longer be purchased",
      CART_TRANSFERRED,
    );
}

export function toCartHoldDTO(row: CartHoldDTO): CartHoldDTO {
  return {
    id: row.id,
    cart_id: row.cart_id,
    company_id: row.company_id,
    holder_module: row.holder_module,
    holder_ref: row.holder_ref,
    state: row.state,
    held_at: row.held_at,
    committed_at: row.committed_at ?? null,
    released_at: row.released_at ?? null,
  };
}
