import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { core } from "../lib/context";
import { commitSalesOrder, salesCapability } from "../sales-scope";

/** Native order.placed is released after the parent checkout and attribution succeed.
 * Forward from this boundary so retrying a completed cart creates no new placement.
 * Provider redelivery can still repeat this message: consumers deduplicate event_id.
 */
export default async function companyOrderPlaced({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const [context] = await core(container).listOrderContexts({
    order_id: data.id,
  });
  if (!context) {
    const { data: orders } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order",
        fields: ["id", "metadata"],
        filters: { id: data.id },
      });
    if (orders[0]?.metadata?.b2b_context)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Company order attribution is missing",
      );
    return;
  }
  if (context.origin === "store" && !context.placed_by_actor_type)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Company order placement actor is missing",
    );
  if (salesCapability(container)) {
    const { data: orders } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order",
        fields: ["id", "is_draft_order"],
        filters: { id: data.id },
      });
    if (orders[0]?.id !== data.id || orders[0]?.is_draft_order !== false)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Sales attribution requires a placed native order",
      );
    // Commit the original prepared responsibility; never infer today's assignee.
    // Failure must retain the native message for retry before forwarding it.
    await commitSalesOrder(container, data.id);
  }
  // Await the provider directly: publication failures must fail this subscriber,
  // allowing its durable native queue to retry instead of acknowledging a lost event.
  await container.resolve(Modules.EVENT_BUS).emit({
    name: "b2b.order.placed",
    data: {
      id: data.id,
      order_id: data.id,
      company_id: context.company_id,
      customer_id: context.customer_id,
      placed_by_actor_type: context.placed_by_actor_type,
      placed_by_actor_id: context.placed_by_actor_id,
      origin: context.origin,
      event_id: `b2b.order.placed:${data.id}`,
    },
  });
}

export const config: SubscriberConfig = {
  event: "order.placed",
  context: { subscriberId: "b2b-core-order-placed" },
};
