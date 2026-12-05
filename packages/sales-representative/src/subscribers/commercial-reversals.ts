import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import type SalesRepresentativeService from "../modules/sales-representative/service";

/** Reversals adjust the original sale attribution, never the portfolio at queue delivery.
 * This analytical projection is asynchronous and is never an access-control source. */
export default async function commercialReversal({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const sales = container.resolve<SalesRepresentativeService>(
    "sales_representative",
  );
  const database = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  if (event.name === "order.canceled") {
    const { rows } = await database.raw(
      `select ctx.company_id, o.id, o.currency_code, o.canceled_at from "order" o join b2b_order_context ctx on ctx.order_id=o.id and ctx.deleted_at is null where o.id=? and o.status='canceled'`,
      [event.data.id],
    );
    if (!rows.length) return;
    const row = rows[0];
    const [sale] = await sales.listSalesFacts(
      { dedupe_key: `order.placed:${row.id}` },
      { take: 1 },
    );
    if (sale?.state === "prepared")
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Original sale attribution is not committed yet",
      );
    // updated_at can move after cancellation while this event is in the queue.
    // Missing owner data must not fabricate a runtime or metadata-change date.
    const canceledAt =
      row.canceled_at == null ? NaN : new Date(row.canceled_at).getTime();
    if (!Number.isFinite(canceledAt))
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Native cancellation timestamp is unavailable",
      );
    await sales.captureFact({
      name: "order.cancelled",
      company_id: row.company_id,
      subject_type: "order",
      subject_id: row.id,
      dedupe_key: `order.cancelled:${row.id}`,
      occurred_at: new Date(canceledAt).toISOString(),
      currency_code: row.currency_code,
      representatives: (sale?.representatives as any) ?? [],
      responsible_user_id: sale?.responsible_user_id ?? null,
      source_type: "order",
      source_id: row.id,
      payload: { attribution_basis: "original_sale" },
    });
    return;
  }
  const { rows } = await database.raw(
    `select distinct r.id,r.amount,r.created_at,p.currency_code,ctx.company_id,ctx.order_id from refund r join payment p on p.id=r.payment_id join order_payment_collection opc on opc.payment_collection_id=p.payment_collection_id and opc.deleted_at is null join b2b_order_context ctx on ctx.order_id=opc.order_id and ctx.deleted_at is null where p.id=? and r.status='succeeded' and r.deleted_at is null`,
    [event.data.id],
  );
  for (const row of rows) {
    const [sale] = await sales.listSalesFacts(
      { dedupe_key: `order.placed:${row.order_id}` },
      { take: 1 },
    );
    if (sale?.state === "prepared")
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Original sale attribution is not committed yet",
      );
    await sales.captureFact({
      name: "order.refunded",
      company_id: row.company_id,
      subject_type: "refund",
      subject_id: row.id,
      dedupe_key: `order.refunded:${row.id}`,
      occurred_at: new Date(row.created_at).toISOString(),
      currency_code: row.currency_code,
      amount: String(row.amount),
      representatives: (sale?.representatives as any) ?? [],
      responsible_user_id: sale?.responsible_user_id ?? null,
      source_type: "order",
      source_id: row.order_id,
      payload: { attribution_basis: "original_sale" },
    });
  }
}
export const config: SubscriberConfig = {
  event: ["order.canceled", "payment.refunded"],
  context: { subscriberId: "manta-sales-commercial-reversals" },
};
