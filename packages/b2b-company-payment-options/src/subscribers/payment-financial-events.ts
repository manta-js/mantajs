import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { paymentService } from "../lib/policy";
import { reconcileOrderSchedule } from "../lib/order-schedule";
export default async function financialEvent({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "payment",
      filters: { id: event.data.id },
      fields: ["id", "payment_collection_id"],
    });
  const id = data[0]?.payment_collection_id;
  if (!id) return;
  const requests = await paymentService(container).listPaymentRequests({
    payment_collection_id: id,
  });
  const orders = new Set(requests.map((r) => r.order_id));
  if (!orders.size) {
    const { data: links } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order_payment_collection",
        filters: { payment_collection_id: id },
        fields: ["order.id"],
      });
    for (const link of links) {
      const orderId = (link as any).order?.id;
      if (orderId) {
        const [schedule] = await paymentService(
          container,
        ).listOrderPaymentSchedules({ order_id: orderId });
        if (schedule) orders.add(orderId);
      }
    }
  }
  for (const orderId of orders)
    await reconcileOrderSchedule(container, orderId);
}
export const config: SubscriberConfig = {
  event: ["payment.captured", "payment.refunded"],
};
