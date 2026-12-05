import { logisticsFixture } from "./logistics-fixtures.mjs";
import { salesFixture } from "./sales-fixtures.mjs";
export async function countsFixture({ sales = false, label = "counts" } = {}) {
  const t = sales ? await salesFixture() : await logisticsFixture(label),
    counts = [];
  for (const v of t.variants)
    t.ok(
      await t.post(
        `/admin/inventory-items/${v.inventory_item_id}/location-levels/${t.target.id}`,
        { stocked_quantity: 8 },
      ),
    );
  const payload = (quantities = [7], key = crypto.randomUUID()) => ({
    stock_location_id: t.target.id,
    operation_key: key,
    lines: quantities.map((counted, i) => ({
      variant_id: t.variants[i].id,
      counted,
    })),
  });
  const create = async (quantities = [7], key) => {
    const r = t.ok(
      await t.post("/admin/consignment/counts", payload(quantities, key)),
      201,
    ).count;
    counts.push(r.id);
    return r;
  };
  const countAction = (id, name, body = {}) =>
    t.post(`/admin/consignment/counts/${id}/${name}`, body);
  const cleanup = async () => {
    await t.db.query(
      "DELETE FROM consignment_stock_effect WHERE operation_id=ANY($1)",
      [counts],
    );
    await t.db.query("DELETE FROM consignment_stock_count WHERE id=ANY($1)", [
      counts,
    ]);
    await t.cleanup();
  };
  return { ...t, payload, createCount: create, countAction, counts, cleanup };
}
