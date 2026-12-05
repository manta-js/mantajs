import type { MedusaContainer } from "@medusajs/framework/types";
import type ConsignmentService from "../modules/consignment/service";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
export const requestFields = [
  "*",
  "company.id",
  "company.name",
  "stock_location.id",
  "stock_location.name",
  "creator.id",
  "creator.first_name",
  "creator.last_name",
  "decision_actor.id",
  "decision_actor.first_name",
  "decision_actor.last_name",
  "fulfillment.*",
  "fulfillment.items.*",
  "lines.*",
  "lines.variant.id",
  "lines.variant.title",
  "lines.variant.sku",
  "lines.variant.product.id",
  "lines.variant.product.title",
];
export async function queryRequests(
  container: MedusaContainer,
  filters: Record<string, unknown>,
) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "consignment_request",
      fields: requestFields,
      filters,
      pagination: { take: 1000, order: { created_at: "DESC" } },
    });
  return data;
}
export function actorName(actor: any) {
  return (
    [actor?.first_name, actor?.last_name].filter(Boolean).join(" ") ||
    "Merchant"
  );
}
export function presentRequest(row: any) {
  const frozen = row.approval_snapshot;
  return {
    id: row.id,
    status: row.status,
    created_at: row.created_at,
    submitted_at: row.submitted_at,
    company: frozen?.company || row.company,
    store: frozen?.store || row.stock_location,
    creator: { name: actorName(row.creator) },
    lines:
      frozen?.lines ||
      row.lines
        .slice()
        .sort((a: any, b: any) => a.position - b.position)
        .map((l: any) => ({
          variant_id: l.variant_id,
          product: l.variant?.product?.title || "Unavailable product",
          variant: l.variant?.title || "Unavailable variant",
          quantity: l.quantity,
        })),
    approval: frozen ? { actor: frozen.actor, date: frozen.date } : null,
    rejection:
      row.status === "rejected"
        ? {
            actor: { name: actorName(row.decision_actor) },
            date: row.decision_at,
            reason: row.rejection_reason,
          }
        : null,
    cancelled_at: row.cancelled_at,
    shipment: row.fulfillment
      ? {
          packed_at: row.fulfillment.packed_at,
          shipped_at: row.fulfillment.shipped_at,
          delivered_at: row.fulfillment.delivered_at,
        }
      : null,
  };
}
export async function readRequest(container: MedusaContainer, id: string) {
  const [row] = await queryRequests(container, { id });
  if (!row)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Request not found");
  const presented = presentRequest(row);
  const [operation] = await container
    .resolve<ConsignmentService>("consignment")
    .listLogisticsOperations({ request_id: id });
  const plan: any = operation?.plan;
  return {
    ...presented,
    preparation_source_id: plan?.source?.id || null,
    logistics_started: !!operation || !!row.fulfillment,
    shipment: presented.shipment
      ? { ...presented.shipment, source: plan?.source, target: plan?.target }
      : null,
  };
}
