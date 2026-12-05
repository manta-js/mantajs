import assert from "node:assert/strict";
import { api, database } from "./environment.mjs";
export async function logisticsFixture(label = "logistics") {
  const db = await database(),
    request = await api(),
    prefix = `${label}-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
  const post = (route, body = {}) => request(route, { method: "POST", body });
  const ok = (r, status = 200) => {
    assert.equal(r.status, status, JSON.stringify(r));
    return r.data;
  };
  const company = ok(
    await post("/admin/b2b/companies", {
      name: prefix,
      slug: prefix,
      currency_code: "eur",
    }),
    201,
  ).company;
  const locations = [];
  for (const suffix of ["warehouse", "store", "other-warehouse"])
    locations.push(
      ok(
        await post("/admin/stock-locations", {
          name: `${prefix}-${suffix}`,
          address: {
            address_1: "1 Synthetic Lane",
            city: "Exampleville",
            postal_code: "00000",
            country_code: "fr",
          },
        }),
      ).stock_location,
    );
  const [source, target, other] = locations;
  ok(
    await post("/admin/consignment/stores", {
      company_id: company.id,
      stock_location_id: target.id,
    }),
  );
  const product = ok(
    await post("/admin/products", {
      title: prefix,
      handle: prefix,
      options: [{ title: "Size", values: ["One", "Two"] }],
      variants: ["One", "Two"].map((size, i) => ({
        title: `Logistics ${size}`,
        sku: prefix + "-" + i,
        manage_inventory: true,
        options: { Size: size },
        prices: [],
      })),
    }),
  ).product;
  const variantData = ok(
    await request(
      `/admin/products/${product.id}?fields=*variants.inventory_items`,
    ),
  ).product.variants;
  const variants = product.variants.map((v) => ({
    ...v,
    inventory_item_id: variantData.find((x) => x.id === v.id).inventory_items[0]
      .inventory_item_id,
  }));
  for (const v of variants)
    for (const [i, l] of locations.entries())
      ok(
        await post(
          `/admin/inventory-items/${v.inventory_item_id}/location-levels`,
          { location_id: l.id, stocked_quantity: i === 0 ? 100 : 0 },
        ),
      );
  const owned = [];
  const action = (id, name, body = {}) =>
    post(`/admin/consignment/requests/${id}/${name}`, body);
  async function create(quantities = [15, 3], approve = true) {
    const lines = quantities.map((quantity, i) => ({
      variant_id: variants[i].id,
      quantity,
    }));
    let r = ok(
      await post("/admin/consignment/requests", {
        stock_location_id: target.id,
        operation_key: crypto.randomUUID(),
        lines,
      }),
      201,
    ).request;
    owned.push(r.id);
    if (approve) {
      ok(await action(r.id, "submit"));
      r = ok(await action(r.id, "approve")).request;
    }
    return r;
  }
  async function levels() {
    return (
      await db.query(
        "SELECT inventory_item_id,location_id,stocked_quantity,reserved_quantity FROM inventory_level WHERE inventory_item_id=ANY($1) AND deleted_at IS NULL ORDER BY inventory_item_id,location_id",
        [variants.map((v) => v.inventory_item_id)],
      )
    ).rows.map((l) => ({
      ...l,
      stocked_quantity: Number(l.stocked_quantity),
      reserved_quantity: Number(l.reserved_quantity),
    }));
  }
  async function cleanup() {
    const reservations = (
      await db.query(
        "SELECT id FROM reservation_item WHERE inventory_item_id=ANY($1) AND deleted_at IS NULL",
        [variants.map((v) => v.inventory_item_id)],
      )
    ).rows;
    for (const r of reservations)
      ok(await request("/admin/reservations/" + r.id, { method: "DELETE" }));
    await db.query(
      "DELETE FROM consignment_stock_effect WHERE operation_id IN (SELECT id FROM consignment_logistics_operation WHERE request_id=ANY($1))",
      [owned],
    );
    await db.query(
      "DELETE FROM consignment_logistics_operation WHERE request_id=ANY($1)",
      [owned],
    );
    const linkTable = (
      await db.query(
        "SELECT table_name AS tablename FROM information_schema.columns WHERE column_name='consignment_request_id' AND table_name LIKE '%fulfillment%' AND table_schema='public'",
      )
    ).rows[0]?.tablename;
    if (linkTable)
      await db.query(
        `DELETE FROM "${linkTable}" WHERE consignment_request_id=ANY($1)`,
        [owned],
      );
    await db.query("DELETE FROM consignment_request WHERE id=ANY($1)", [owned]);
    await db.query(
      "DELETE FROM consignment_company_stock_location WHERE stock_location_id=$1 AND b2b_company_id=$2",
      [target.id, company.id],
    );
    for (const v of variants)
      for (const l of locations) {
        if (
          !(
            await db.query(
              "SELECT id FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
              [v.inventory_item_id, l.id],
            )
          ).rows.length
        )
          continue;
        ok(
          await post(
            `/admin/inventory-items/${v.inventory_item_id}/location-levels/${l.id}`,
            { stocked_quantity: 0 },
          ),
        );
        ok(
          await request(
            `/admin/inventory-items/${v.inventory_item_id}/location-levels/${l.id}`,
            { method: "DELETE" },
          ),
        );
      }
    for (const l of locations)
      ok(await request("/admin/stock-locations/" + l.id, { method: "DELETE" }));
    ok(await request("/admin/products/" + product.id, { method: "DELETE" }));
    await db.query("DELETE FROM b2b_company WHERE id=$1", [company.id]);
    await db.end();
  }
  return {
    db,
    request,
    post,
    ok,
    company,
    source,
    target,
    other,
    variants,
    product,
    owned,
    create,
    action,
    levels,
    cleanup,
    prefix,
  };
}
