import type { Approval } from "../lib/types";
export function resource(
  id: string,
  snapshot: Readonly<Record<string, unknown>>,
) {
  if (snapshot.acceptance_id)
    return {
      cart_id: null,
      resource_reference: { type: "draft_order", id },
      resource_revision: snapshot.revision,
      proposition_id: snapshot.proposition_id,
      acceptance_id: snapshot.acceptance_id,
    };
  return { cart_id: id, resource_reference: { type: "cart", id } };
}
export function present(row: {
  data: unknown;
  created_at?: Date;
  updated_at?: Date;
}) {
  const value = row.data as Approval;
  return {
    ...value,
    ...resource(value.cart_id, value.snapshot),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
