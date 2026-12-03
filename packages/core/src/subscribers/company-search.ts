import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { companySearchEvents, ingestCompanySearchEvent } from "../lib/company-search-events";

export default async function companySearch({ event, container }: SubscriberArgs<{ id: string | string[] }>) {
  await ingestCompanySearchEvent(event, container);
}
export const config: SubscriberConfig = {
  event: companySearchEvents,
  context: { subscriberId: "b2b-core-company-search" },
};
