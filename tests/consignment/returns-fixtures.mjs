import { logisticsFixture } from "./logistics-fixtures.mjs";
export async function returnsFixture(label = "returns") {
  const t = await logisticsFixture(label),
    owned = [];
  for (const v of t.variants)
    await t.post(
      `/admin/inventory-items/${v.inventory_item_id}/location-levels/${t.target.id}`,
      { stocked_quantity: 10 },
    );
  const payload = (quantities = [2, 3], key = crypto.randomUUID()) => ({
    stock_location_id: t.target.id,
    operation_key: key,
    lines: quantities.map((quantity, i) => ({
      variant_id: t.variants[i].id,
      quantity,
    })),
  });
  const create = async (quantities = [2, 3]) => {
    const r = t.ok(
      await t.post("/admin/consignment/returns", payload(quantities)),
      201,
    ).return;
    owned.push(r.id);
    return r;
  };
  const action = (id, name, body = {}) =>
    t.post(`/admin/consignment/returns/${id}/${name}`, body);
  const cleanup = async () => {
    // Only our disposable rows; native stock is removed through native API by base cleanup.
    await t.db.query(
      "DELETE FROM consignment_stock_effect WHERE operation_id IN (SELECT id FROM consignment_logistics_operation WHERE return_id=ANY($1))",
      [owned],
    );
    await t.db.query(
      "DELETE FROM consignment_logistics_operation WHERE return_id=ANY($1)",
      [owned],
    );
    const tables = (
      await t.db.query(
        "SELECT table_name FROM information_schema.columns WHERE column_name='consignment_return_id' AND table_schema='public' AND table_name LIKE '%fulfillment%'",
      )
    ).rows;
    for (const { table_name } of tables)
      await t.db.query(
        `DELETE FROM "${table_name}" WHERE consignment_return_id=ANY($1)`,
        [owned],
      );
    await t.db.query("DELETE FROM consignment_return WHERE id=ANY($1)", [
      owned,
    ]);
    await t.cleanup();
  };
  return { ...t, payload, create, action, returnOwned: owned, cleanup };
}
