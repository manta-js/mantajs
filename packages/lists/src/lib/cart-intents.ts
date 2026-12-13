import type { MedusaContainer } from "@medusajs/framework/types";
import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { core, getCart, requireCompany } from "@mantajs/core/lib/context";
import { guardCompanyCartMutation } from "@mantajs/core/lib/cart-hold";
import { CartLineItemIntentError, type CartLineItemIntentInput } from "@mantajs/core/lib/cart-line-item-intents";
import { assertAccess, selectItems, ListsError, type ListContext } from "./policy";
import { getSettings, lists } from "./settings";

export const listCartIntentWorkflowId = "manta-saved-list-cart-intent-v1";
/** Persistence enforces one variant per list. Preserve whole-list support rather
 * than inheriting the direct Cart endpoint's 100-line request cap. */
export function resolveListCartIntentItems(items: Parameters<typeof selectItems>[0], ids?: readonly string[]) {
  return selectItems(items, ids).sort((a, b) => a.variant_id.localeCompare(b.variant_id));
}
export type ListCartIntentInput = CartLineItemIntentInput & {
  list_id: string;
  selected_item_ids: string[] | null;
  sales_channel_ids: string[];
};

/** Current source and destination checks, including on an already-completed replay.
 * The workflow repeats these inside the native Cart lock before any line write. */
export async function authorizeListCartIntent(container: MedusaContainer, input: ListCartIntentInput) {
  await container.resolve(Modules.CUSTOMER).retrieveCustomer(input.actor_id);
  const settings = await getSettings(container);
  if (!settings.enabled) throw new ListsError("disabled", "Lists usage is disabled");
  const ctx: ListContext = input.scope.type === "company"
    ? { scope: "company", company_id: input.scope.company_id, customer_id: input.actor_id }
    : { scope: "personal", customer_id: input.actor_id };
  if (ctx.scope === "company") await requireCompany(container, ctx.company_id!, ctx.customer_id);
  const list = await lists(container).retrieveSavedList(input.list_id, { relations: ["items"] });
  if (!(list.scope === "template" ? settings.templates_enabled : list.scope === "company" ? settings.company_enabled : settings.personal_enabled))
    throw new ListsError("disabled", "Lists usage is disabled");
  assertAccess(list, ctx);
  const current = resolveListCartIntentItems(list.items, input.selected_item_ids ?? undefined);
  if (JSON.stringify(current) !== JSON.stringify(input.items))
    throw new CartLineItemIntentError(409, "cart_intent_conflict", "The list changed. Reconcile this cart action before starting another gesture.");
  const cart = await getCart(container, input.cart_id);
  if (!cart.sales_channel_id || !input.sales_channel_ids.includes(cart.sales_channel_id))
    throw new ListsError("forbidden", "Cart sales channel is not available");
  if (ctx.scope === "company") {
    await guardCompanyCartMutation(container, { company_id: ctx.company_id!, customer_id: ctx.customer_id, cart_id: cart.id });
  } else {
    const bindings = await core(container).listCartContexts({ cart_id: cart.id });
    if (cart.customer_id !== ctx.customer_id || bindings.length || cart.metadata?.b2b_context || cart.completed_at)
      throw new ListsError("forbidden", "Select an active personal cart owned by this Customer");
  }
  return cart;
}

/** Defense independent of Core's exact workflow policy and plugin loader order. */
export function guardListCartIntentRunner(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  const segment = req.originalUrl.split("?")[0].split("/")[3];
  let id: string | undefined;
  try { id = segment ? decodeURIComponent(segment).toLowerCase() : undefined; }
  catch { throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid URL encoding"); }
  if (id === listCartIntentWorkflowId || id === "lists-add-personal-to-cart")
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Use the dedicated Lists Cart intent API");
  next();
}
