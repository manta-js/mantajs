import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import assert from "node:assert/strict";
export default async function cleanup({ container }: ExecArgs) {
  const db = new URL(process.env.DATABASE_URL!);
  assert.equal(db.pathname, "/medusa_b2b_consignment_import");
  assert.ok(["127.0.0.1", "localhost"].includes(db.hostname));
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const reportIds = JSON.parse(
    process.env.CONSIGNMENT_CLEANUP_REPORT_IDS || "null",
  );
  assert.ok(
    Array.isArray(reportIds) &&
      reportIds.every(
        (id) => typeof id === "string" && id.startsWith("csale_"),
      ),
  );
  if (!reportIds.length) return;
  const { data: reports } = await query.graph({
    entity: "consignment_sales_report",
    fields: ["id", "operation_key"],
    filters: { id: reportIds },
    pagination: { take: reportIds.length },
  });
  const ownedKeys = new Set(
    reports.map((r) => `consignment:sales:${r.operation_key}`),
  );
  const ids: string[] = [];
  for (let skip = 0; ; skip += 100) {
    const { data } = await query.graph({
      entity: "order",
      fields: [
        "id",
        "metadata",
        "items.product_title",
        "fulfillments.id",
        "fulfillments.metadata",
      ],
      pagination: { skip, take: 100, order: { id: "ASC" } },
    });
    for (const o of data) {
      if (
        ownedKeys.has((o.metadata as any)?.consignment_sales_operation) &&
        o.items?.every((i: any) =>
          /^sales-(?:browser-)?\d/.test(i.product_title),
        )
      ) {
        for (const f of o.fulfillments || []) {
          if (f.metadata?.consignment_sales_order_id !== o.id) continue;
          const fulfillment: any = container.resolve(Modules.FULFILLMENT);
          await container.resolve(ContainerRegistrationKeys.LINK).dismiss({
            [Modules.ORDER]: { order_id: o.id },
            [Modules.FULFILLMENT]: { fulfillment_id: f.id },
          });
          await fulfillment.updateFulfillment(f.id, {
            canceled_at: new Date(),
          });
          await fulfillment.deleteFulfillment(f.id);
        }
        ids.push(o.id);
      }
    }
    if (data.length < 100) break;
  }
  if (ids.length) await container.resolve(Modules.ORDER).deleteOrders(ids);
  console.log(
    "PASS public native cleanup of owned disposable sales Orders:",
    ids.length,
  );
}
