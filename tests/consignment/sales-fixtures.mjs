import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { root } from "./environment.mjs";
import { logisticsFixture } from "./logistics-fixtures.mjs";
export async function salesFixture(label = "sales") {
  const f = await logisticsFixture(label);
  f.ok(
    await f.post("/admin/products/" + f.product.id, { status: "published" }),
  );
  const storeResponse = f.ok(await f.request("/admin/stores"));
  const channel = storeResponse.stores[0].default_sales_channel_id;
  f.ok(
    await f.post(`/admin/sales-channels/${channel}/products`, {
      add: [f.product.id],
    }),
  );
  // Consignment sales must not require a warehouse/channel association.
  for (const v of f.variants) {
    f.ok(
      await f.post(`/admin/products/${f.product.id}/variants/${v.id}`, {
        prices: [{ currency_code: "eur", amount: 80 }],
      }),
    );
    f.ok(
      await f.post(
        `/admin/inventory-items/${v.inventory_item_id}/location-levels/${f.target.id}`,
        { stocked_quantity: 15 },
      ),
    );
  }
  const reports = [];
  const today = new Date().toISOString().slice(0, 10);
  const body = (quantities = [5], extra = {}) => ({
    stock_location_id: f.target.id,
    operation_key: crypto.randomUUID(),
    period_start: today,
    period_end: today,
    lines: quantities.map((quantity, i) => ({
      variant_id: f.variants[i].id,
      quantity,
    })),
    ...extra,
  });
  async function create(data = body()) {
    const r = f.ok(
      await f.post("/admin/consignment/sales-reports", data),
      201,
    ).report;
    reports.push(r.id);
    return r;
  }
  const validate = (id) =>
    f.post(`/admin/consignment/sales-reports/${id}/validate`);
  const read = (id) => f.request("/admin/consignment/sales-reports/" + id);
  const originalCleanup = f.cleanup;
  async function cleanup() {
    const nativeCleanup = spawnSync(
      "node",
      [
        root +
          "/artifacts/consignment-consumer/node_modules/@medusajs/cli/cli.js",
        "exec",
        "./src/scripts/cleanup-sales-fixtures.js",
      ],
      {
        cwd: root + "/artifacts/consignment-consumer",
        encoding: "utf8",
        env: {
          ...process.env,
          MEDUSA_DISABLE_TELEMETRY: "true",
          CONSIGNMENT_CLEANUP_REPORT_IDS: JSON.stringify(reports),
        },
      },
    );
    assert.equal(
      nativeCleanup.status,
      0,
      nativeCleanup.stdout + nativeCleanup.stderr,
    );
    const table = (
      await f.db.query(
        "SELECT tablename FROM pg_tables WHERE tablename LIKE '%consignment%order%' AND schemaname='public'",
      )
    ).rows.find((r) => r.tablename.includes("sales"))?.tablename;
    // Preserve native soft-deleted Order history. Public native service cleanup is
    // separate from owning Consignment test rows; no native SQL mutation.
    if (table)
      await f.db.query(
        `DELETE FROM "${table}" WHERE consignment_sales_report_id=ANY($1)`,
        [reports],
      );
    await f.db.query(
      "DELETE FROM consignment_stock_effect WHERE operation_id=ANY($1)",
      [reports],
    );
    await f.db.query("DELETE FROM consignment_sales_report WHERE id=ANY($1)", [
      reports,
    ]);
    await originalCleanup();
  }
  return { ...f, channel, body, create, validate, read, reports, cleanup };
}
