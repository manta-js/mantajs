import type { MedusaContainer } from "@medusajs/framework/types";
import { processPendingOfferDeliveries } from "../negotiation/lib/delivery";
export default async function processOfferDeliveries(
  container: MedusaContainer,
) {
  await processPendingOfferDeliveries(container);
}
export const config = {
  name: "process-offer-deliveries",
  schedule: "* * * * *",
};
