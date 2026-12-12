import { cartActionDetails } from "./cart-action-details";
import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { core } from "./context";

export const cartActions = ["created", "contact_updated", "items_added", "item_updated", "items_deleted", "promotions_updated", "shipping_updated", "taxes_updated", "payment_collection_created", "payment_session_created", "payment_session_updated", "customer_attached", "completed"] as const;
export type CartAction = typeof cartActions[number];
export type CartActionInput = { cart_id: string; company_id?: string; customer_id?: string; action: CartAction; details?: Record<string, unknown>; skip?: boolean };
/** Only successful workflow steps call this. Never persist provider data, request
 * bodies, contact details or mutable Cart customer attribution as an actor. */
export async function persistCartAction(scope: MedusaContainer, input: CartActionInput, idempotencyKey: string) {
  if (input.skip) return null;
  if (!input.company_id || !input.customer_id || !idempotencyKey || !cartActions.includes(input.action)) throw Error("Cart action requires authenticated actor and workflow identity");
  const id = `bcact_${createHash("sha256").update(`${idempotencyKey}:${input.cart_id}:${input.action}`).digest("hex")}`;
  const service = core(scope);
  const [binding] = await service.listCartContexts({ cart_id: input.cart_id, company_id: input.company_id }, { take: 1 });
  if (!binding) throw Error("Cart action Company attribution missing");
  const [existing] = await service.listCartActivities({ id }, { take: 1 });
  if (existing) return id;
  const details = cartActionDetails(input.details);
  try {
    await service.createCartActivities({ id, cart_id: input.cart_id, company_id: input.company_id, action: input.action, actor_type: "customer", actor_id: input.customer_id, occurred_at: new Date(), details });
  } catch (error) {
    // A resumed workflow step can race its original write after acknowledgement loss.
    if (!((error as any).code === "23505" || (error as any).cause?.code === "23505")) throw error;
    if (!(await service.listCartActivities({ id }, { take: 1 })).length) throw error;
  }
  return id;
}
