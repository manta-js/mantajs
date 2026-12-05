import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import type SalesRepresentativeService from "../modules/sales-representative/service";

/** Native grouped order.placed is released only after the parent workflow succeeds.
 * It also covers processPayment/webhook completion outside Core's HTTP wrapper.
 * Membership is never recomputed at delivery: the prepared attribution is immutable. */
export default async function commitOrderAttribution({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const sales = container.resolve<SalesRepresentativeService>(
    "sales_representative",
  );
  const fact = await sales.getFactByKey(`order.placed:${data.id}`);
  if (!fact || fact.state === "committed") return; // historical/unattributed orders stay unknown.
  const { data: orders } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: ["id", "is_draft_order"],
      filters: { id: data.id },
    });
  if (!orders[0] || orders[0].is_draft_order)
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Order is not durably placed",
    );
  const [context] = await container
    .resolve<any>("b2b_core")
    .listOrderContexts({ order_id: data.id }, { take: 1 });
  if (!context || context.company_id !== fact.company_id)
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Order attribution does not match the recorded sale",
    );
  await sales.commitFact(fact.dedupe_key, data.id);
}
export const config: SubscriberConfig = {
  event: "order.placed",
  context: { subscriberId: "manta-sales-commit-order-attribution" },
};
