import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { B2BEvents } from "../extensions/events";
export type BuyerNotice = { status: "pending" | "sent" | "not_sent" | "failed" | "unknown"; reason?: string; notification_id?: string; at?: string };
/** Native Notification is the delivery journal. Only authorized page Buyer IDs
 * enter this bounded latest-per-resource query; no email, template data, provider
 * payload or arbitrary provider error leaves the module boundary. */
export async function buyerNoticeDeliveries(scope: MedusaContainer, buyerIds: string[]): Promise<Map<string, BuyerNotice>> {
  const ids = [...new Set(buyerIds)];
  if (ids.length > 100) throw Error("Buyer notification projection requires a bounded page");
  const result = new Map<string, BuyerNotice>(ids.map(id => [id, { status: "unknown", reason: "notification_not_recorded" }]));
  if (!ids.length) return result;
  if (scope.hasRegistration && !scope.hasRegistration(Modules.NOTIFICATION)) return new Map(ids.map(id => [id, { status: "not_sent" as const, reason: "email_provider_not_configured" }]));
  try {
    const db = scope.resolve<any>(ContainerRegistrationKeys.PG_CONNECTION);
    const rows = await db("notification").distinctOn("resource_id").select("id", "resource_id", "status", "provider_id", "created_at")
      .whereNull("deleted_at").where({ resource_type: "b2b_buyer", trigger_type: B2BEvents.BUYER_GRANTED, channel: "email" }).whereIn("resource_id", ids)
      .orderBy("resource_id", "asc").orderBy("created_at", "desc").orderBy("id", "desc");
    for (const row of rows) if (ids.includes(row.resource_id)) result.set(row.resource_id, {
      status: row.status === "success" ? "sent" : row.status === "failure" ? row.provider_id ? "failed" : "not_sent" : "pending",
      ...(row.status === "failure" ? { reason: row.provider_id ? "notification_provider_failed" : "email_provider_not_configured" } : {}),
      notification_id: row.id, at: new Date(row.created_at).toISOString(),
    });
  } catch { for (const id of ids) result.set(id, { status: "unknown", reason: "notification_status_unavailable" }); }
  return result;
}
/** An access grant is never rolled back just because email delivery is pending
 * or unavailable. Native B2B event processing owns the actual send. */
export async function grantedBuyerNotice(scope: MedusaContainer, buyerId: string, alreadyActive: boolean): Promise<BuyerNotice> {
  const delivery = (await buyerNoticeDeliveries(scope, [buyerId])).get(buyerId)!;
  return delivery.status === "unknown" && !alreadyActive ? { status: "pending", reason: delivery.reason } : delivery;
}
export const BUYER_NOTICE_TEMPLATE = "b2b-company-member-added";
export const buyerNoticeKey = (eventId: string) => `b2b-company-member-added:${eventId}`;
