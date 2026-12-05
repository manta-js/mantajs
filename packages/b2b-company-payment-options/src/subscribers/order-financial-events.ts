import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { paymentService } from "../lib/policy";
import { reconcileOrderSchedule } from "../lib/order-schedule";
export default async function orderEvent({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const [schedule] = await paymentService(container).listOrderPaymentSchedules({
    order_id: event.data.id,
  });
  if (schedule) await reconcileOrderSchedule(container, event.data.id);
}
export const config: SubscriberConfig = {
  event: ["order.updated", "order.canceled"],
};
