import { cartActionDetails } from "./cart-action-details";
export type CartMilestone = { kind: "created" | "updated" | "held" | "released" | "transferred" | "completed" | "ordered"; at: string; actor_id?: string | null };
/** Projections of durable timestamps, not a synthetic audit journal. A reused
 * CartHold retains only its current cycle; updated_at does not identify an actor. */
export function cartMilestones(cart: any, context: any, hold: any, checkout?: { created_at?: unknown } | null): CartMilestone[] {
  const facts: CartMilestone[] = [];
  const add = (kind: CartMilestone["kind"], value: unknown, actor_id?: string | null) => {
    if (!value) return;
    const timestamp = new Date(value as string);
    if (Number.isNaN(timestamp.getTime())) return;
    facts.push({ kind, at: timestamp.toISOString(), ...(actor_id ? { actor_id } : {}) });
  };
  // The linked Buyer is not an author for Admin/import/system/legacy carts.
  // Only the Store creation hook binds the authenticated Customer as creator.
  add("created", cart.created_at, context.origin === "store" ? context.customer_id : null);
  if (cart.updated_at && new Date(cart.updated_at).getTime() !== new Date(cart.created_at).getTime()) add("updated", cart.updated_at);
  add("held", hold?.held_at);
  add("released", hold?.released_at);
  add("transferred", hold?.committed_at);
  add("completed", cart.completed_at);
  add("ordered", checkout?.created_at);
  return facts.sort((a, b) => b.at.localeCompare(a.at) || a.kind.localeCompare(b.kind));
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { core } from "./context";
import { withSalesFilter } from "../sales-scope";
import { cartDetailAllows } from "./admin-cart-checkout";
const activityQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20), offset: z.coerce.number().int().min(0).default(0) }).strict();
/** Cart permission permits the log, not a free Customer/User directory. Names
 * are page-bounded and only expanded under the matching native permission. */
export async function cartActionsPage(req: MedusaRequest, companyId: string, cartId: string, limit = 20, offset = 0) {
  const [rows, count] = await core(req.scope).listAndCountCartActivities({ cart_id: cartId, company_id: companyId }, { take: limit, skip: offset, order: { occurred_at: "DESC", id: "DESC" } });
  const actors = new Map<string, { first_name: string | null; last_name: string | null }>();
  await Promise.all((["customer", "user"] as const).map(async type => {
    const ids = [...new Set(rows.filter(row => row.actor_type === type && row.actor_id).map(row => row.actor_id!))];
    if (!ids.length || !(await cartDetailAllows(req, type))) return;
    const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({ entity: type, fields: ["id", "first_name", "last_name"], filters: { id: ids }, pagination: { take: ids.length } });
    for (const row of data) if (ids.includes(row.id)) actors.set(`${type}:${row.id}`, { first_name: row.first_name ?? null, last_name: row.last_name ?? null });
  }));
  return { activity: rows.map(row => ({ id: row.id, kind: row.action, at: new Date(row.occurred_at).toISOString(), recorded: true,
    actor: actors.has(`${row.actor_type}:${row.actor_id}`) ? { type: row.actor_type, id: row.actor_id, ...actors.get(`${row.actor_type}:${row.actor_id}`) } : { type: row.actor_type },
    details: cartActionDetails(row.details),
  })), count, limit, offset };
}
export async function cartActivity(req: MedusaRequest, res: MedusaResponse) {
  const result = activityQuery.safeParse(req.query);
  if (!result.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid Cart activity pagination");
  const [ctx] = await core(req.scope).listCartContexts(withSalesFilter(req.scope, { cart_id: req.params.id }, "owned"), { take: 1 });
  if (!ctx || ctx.cart_id !== req.params.id) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart not found");
  return res.json(await cartActionsPage(req, ctx.company_id, ctx.cart_id, result.data.limit, result.data.offset));
}

/** Existing successful transfer request provenance, without extending its saga.
 * A committed source Cart cannot transfer again. Failed/incomplete requests are
 * not claimed as successful actions, and recovery is not attributed to requester. */
export async function cartTransferRequestFact(req: MedusaRequest, companyId: string, cartId: string) {
  if (!req.scope.hasRegistration?.("b2b_proposition_management")) return null;
  const service = req.scope.resolve<import("../modules/b2b-proposition-management/service").default>("b2b_proposition_management");
  const [row] = await service.listCartTransfers({ company_id: companyId, source_cart_id: cartId, state: "committed" }, { take: 1, order: { created_at: "ASC" }, select: ["id", "company_id", "source_cart_id", "actor_type", "actor_id", "created_at", "hold_committed_at", "state"] });
  if (!row?.hold_committed_at || row.company_id !== companyId || row.source_cart_id !== cartId) return null;
  const actor: { type: string; id?: string; first_name?: string | null; last_name?: string | null } = { type: row.actor_type };
  if (["user", "customer"].includes(row.actor_type) && row.actor_id && await cartDetailAllows(req, row.actor_type as "user" | "customer")) {
    const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({ entity: row.actor_type, fields: ["id", "first_name", "last_name"], filters: { id: row.actor_id }, pagination: { take: 1 } });
    const person = data.find(person => person.id === row.actor_id);
    if (person) Object.assign(actor, { id: row.actor_id, first_name: person.first_name ?? null, last_name: person.last_name ?? null });
  }
  return { id: `transfer-request:${row.id}`, kind: "transfer_requested", at: new Date(row.created_at).toISOString(), actor, recorded: true };
}
