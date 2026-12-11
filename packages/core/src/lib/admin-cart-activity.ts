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
