import type { MedusaRequest } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { authorizeAdmin } from "./authorize-admin";
import { core } from "./context";

/** Additional native resource permissions remain necessary for optional detail
 * expansions. Refusal omits the expansion, never the authorized Cart itself. */
export async function cartDetailAllows(req: MedusaRequest, resource: "order" | "customer" | "user") {
  let allowed = false;
  try { await authorizeAdmin([{ resource, operation: "read" }])(req, {} as any, (error?: unknown) => { allowed = !error; }); }
  catch (error) {
    if (["forbidden", "unauthorized", "not_allowed"].includes((error as { type?: string }).type || "")) return false;
    throw error;
  }
  return allowed;
}
export async function cartCheckoutFact(req: MedusaRequest, cartId: string, companyId: string) {
  if (!(await cartDetailAllows(req, "order"))) return null;
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data: links } = await query.graph({ entity: "order_cart", fields: ["order_id"], filters: { cart_id: cartId }, pagination: { take: 2 } });
  if (links.length !== 1 || !links[0].order_id) return null;
  const orderId = links[0].order_id;
  const [context] = await core(req.scope).listOrderContexts({ order_id: orderId, company_id: companyId }, { take: 1 });
  if (!context || context.company_id !== companyId) return null;
  const { data: orders } = await query.graph({ entity: "order", fields: ["id", "display_id", "created_at"], filters: { id: orderId }, pagination: { take: 1 } });
  const order = orders.find((row: any) => row.id === orderId);
  if (!order) return null;
  let actor: { type: string; name: string | null } | null = context.placed_by_actor_type ? { type: context.placed_by_actor_type, name: null } : null;
  const actorId = context.placed_by_actor_id;
  if (actorId && (context.placed_by_actor_type === "user" && await cartDetailAllows(req, "user") || context.placed_by_actor_type === "customer" && await cartDetailAllows(req, "customer"))) {
    let person;
    try { person = context.placed_by_actor_type === "user"
      ? await req.scope.resolve(Modules.USER).retrieveUser(actorId, { select: ["id", "first_name", "last_name"] })
      : await req.scope.resolve(Modules.CUSTOMER).retrieveCustomer(actorId, { select: ["id", "first_name", "last_name"] }); }
    catch (error) { if ((error as { type?: string }).type !== "not_found") throw error; }
    if (person) actor = { type: context.placed_by_actor_type!, name: [person.first_name, person.last_name].filter(Boolean).join(" ").trim() || null };
  }
  return { order_id: order.id, display_id: order.display_id, created_at: order.created_at, actor };
}
