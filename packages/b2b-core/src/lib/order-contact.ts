import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

/** Persist the transaction recipient without using it as a Customer identity. */
export async function applyCompanyOrderContact(
  container: MedusaContainer,
  order: { id: string; email?: string | null },
  contactEmail: unknown,
) {
  if (typeof contactEmail !== "string") return order.email ?? null;
  if (order.email !== contactEmail)
    await container.resolve(Modules.ORDER).updateOrders(order.id, {
      email: contactEmail,
    });
  return contactEmail || null;
}
