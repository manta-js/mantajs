import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { MedusaError, Modules, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { B2BEvents, type B2BBuyerGrantedPayload } from "../extensions/events";
import { BUYER_NOTICE_TEMPLATE, buyerNoticeKey } from "../lib/buyer-notifications";
import { memberAddedEmailContent } from "../emails";
/** Privileged administrative grants respect the existing email enabled switch.
 * Native Notification persists failures, including absent
 * providers. Its per-event idempotency key distinguishes revoke/regrant. */
export default async function companyBuyerGranted({ event: { data }, container }: SubscriberArgs<B2BBuyerGrantedPayload>) {
  if (data?.schema_version !== 1 || data.origin !== "admin" || data.actor?.type !== "user" || !data.actor.id || data.resource?.type !== "buyer" || !data.resource.id || data.action !== "granted" || !data.event_id) return;
  const service = container.resolve<any>("b2b_core");
  const [settings] = await service.listAdmissionSettings({ id: "default" }, { take: 1 });
  if (settings?.enabled !== true) return;
  const [buyer] = await service.listBuyers({ id: data.resource.id, company_id: data.company_id, customer_id: data.customer_id, active: true }, { take: 1 });
  if (!buyer) return;
  let customer;
  try { customer = await container.resolve(Modules.CUSTOMER).retrieveCustomer(data.customer_id); }
  catch (error) { if (MedusaError.isMedusaError(error) && error.type === MedusaError.Types.NOT_FOUND) return; throw error; }
  if (!customer.has_account || !customer.email) return;
  const company = await service.retrieveCompany(data.company_id);
  // Serialize one event's redeliveries; do not claim a cross-provider exactly-once
  // guarantee. Native Notification retains its own idempotency/retry semantics.
  await container.resolve(Modules.LOCKING).execute(buyerNoticeKey(data.event_id), async () => {
    try {
      await container.resolve(Modules.NOTIFICATION).createNotifications({
        to: customer.email!, channel: "email", template: BUYER_NOTICE_TEMPLATE,
        trigger_type: B2BEvents.BUYER_GRANTED, resource_type: "b2b_buyer", resource_id: buyer.id, receiver_id: customer.id,
        idempotency_key: buyerNoticeKey(data.event_id),
        content: await memberAddedEmailContent({ companyName: company.name, customerName: [customer.first_name, customer.last_name].filter(Boolean).join(" ") }),
        data: { companyId: company.id, companyName: company.name, customerId: customer.id, customerName: [customer.first_name, customer.last_name].filter(Boolean).join(" ") },
      });
    } catch {
      // Native Notification records failure before throwing. Access already
      // stands; email failure must never masquerade as an invitation failure.
      // No raw provider error or credential-bearing payload is logged here.
      container.resolve<any>(ContainerRegistrationKeys.LOGGER).warn("Company access granted; the native email notice could not be sent. Review its Native Notification record.");
    }
  }, { timeout: 10 });
}
export const config: SubscriberConfig = { event: B2BEvents.BUYER_GRANTED, context: { subscriberId: "b2b-core-company-member-added" } };
