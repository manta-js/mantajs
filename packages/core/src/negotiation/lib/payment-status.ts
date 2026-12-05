import type { MedusaContainer } from "@medusajs/framework/types";
import { getOrderDetailWorkflow } from "@medusajs/medusa/core-flows";

// Native Medusa order payment states. These remain independent of the commercial decision.
const statuses = [
  "not_paid",
  "awaiting",
  "captured",
  "partially_captured",
  "partially_refunded",
  "refunded",
  "canceled",
  "requires_action",
  "authorized",
  "partially_authorized",
] as const;
export type NativePaymentStatus = (typeof statuses)[number];
export type LinkedOrderPayment = {
  order_id: string;
  status: NativePaymentStatus | null;
};
type NativeOrderReader = (
  scope: MedusaContainer,
  id: string,
) => Promise<{
  id?: string;
  payment_status?: unknown;
}>;

const readNativeOrder: NativeOrderReader = async (scope, id) => {
  // The native workflow includes payment_collections.* and aggregates captures,
  // refunds and authorization itself. currency_code supplies its currency epsilon.
  const { result } = await getOrderDetailWorkflow(scope).run({
    input: { order_id: id, fields: ["id", "currency_code"] },
  });
  return result;
};

/** Read-only projection after the caller has authorized the negotiation's Company.
 * Nothing is inferred from confirmed or persisted back to the proposition. The reader
 * argument supplies the native boundary in isolated tests; production uses Medusa.
 */
export async function linkedOrderPayment(
  scope: MedusaContainer,
  proposition: { status?: string; order_id?: string | null },
  read: NativeOrderReader = readNativeOrder,
): Promise<LinkedOrderPayment | null> {
  if (proposition.status !== "confirmed" || !proposition.order_id) return null;
  const payment: LinkedOrderPayment = {
    order_id: proposition.order_id,
    status: null,
  };
  try {
    const native = await read(scope, proposition.order_id);
    if (
      native.id === proposition.order_id &&
      typeof native.payment_status === "string" &&
      (statuses as readonly string[]).includes(native.payment_status)
    )
      payment.status = native.payment_status as NativePaymentStatus;
  } catch {
    // An informational read failure is explicitly unavailable, never "paid" or "not paid".
  }
  // Explicit Store/Admin allowlist: no collections, provider data, amounts or metadata.
  return payment;
}
