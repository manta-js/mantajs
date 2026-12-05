import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { episode } from "../../../tests/consignment/environment.mjs";
import { returnsFixture } from "../../../tests/consignment/returns-fixtures.mjs";
const red = process.argv.includes("--red");
assert.ok(process.argv.slice(2).every((a) => a === "--red"));
const t = await returnsFixture("return-lookup"),
  { ok, post, request, db } = t,
  products = [],
  checks = [];
const check = (s) => {
  checks.push(s);
  console.log("PASS", s);
};
const before = (
  await db.query(
    "SELECT * FROM inventory_level WHERE inventory_item_id<>ALL($1) ORDER BY id",
    [t.variants.map((v) => v.inventory_item_id)],
  )
).rows;
const ownItems = [];
async function createProduct(title, variants) {
  const p = ok(
    await post("/admin/products", {
      title,
      handle: t.prefix + "-" + products.length,
      options: [{ title: "Size", values: variants.map((v) => v.title) }],
      variants: variants.map((v) => ({
        ...v,
        options: { Size: v.title },
        prices: [],
      })),
    }),
  ).product;
  products.push(p.id);
  return p;
}
async function stock(p, index = 0) {
  const product = ok(
    await request(
      `/admin/products/${p.id}?fields=id,variants.id,variants.title,variants.sku,*variants.inventory_items`,
    ),
  ).product;
  const v = product.variants[index],
    item = v.inventory_items[0].inventory_item_id;
  ownItems.push(item);
  ok(
    await post(`/admin/inventory-items/${item}/location-levels`, {
      location_id: t.target.id,
      stocked_quantity: 9,
    }),
  );
  const reservation = ok(
    await post("/admin/reservations", {
      inventory_item_id: item,
      location_id: t.target.id,
      quantity: 2,
    }),
  ).reservation;
  return { variant: v, item, reservation };
}
const lookup = (q) =>
  request(
    `/admin/consignment/variants?return_store_id=${t.target.id}&q=${encodeURIComponent(q)}`,
  );
try {
  const term = t.prefix + "-matching";
  const p = await createProduct(
    "Lookup pagination fixture",
    Array.from({ length: red ? 31 : 101 }, (_, i) => ({
      title: term + "-ineligible-" + String(i).padStart(2, "0"),
      sku: term + "-u" + i,
      manage_inventory: false,
    })),
  );
  // Separate final product/variant ensures the eligible match is later than page1
  // under both the original native creation order and the corrected id ordering.
  const eligible = await createProduct("Later eligible fixture", [
    {
      title: term + "-eligible",
      sku: t.prefix + "-eligible-sku",
      manage_inventory: true,
    },
  ]);
  const e = await stock(eligible);
  const catalog = ok(
    await request("/admin/consignment/variants?q=" + encodeURIComponent(term)),
  ).variants;
  assert.equal(catalog.length, 30);
  assert.ok(
    !catalog.some((v) => v.id === e.variant.id),
    "Fixture must put eligible match after original page1",
  );
  const r = await lookup(term);
  assert.equal(r.status, 200);
  const found = r.data.variants.some((v) => v.id === e.variant.id);
  if (red) {
    assert.equal(found, false);
    await writeFile(
      episode + "/preuves/increment-06/review-lookup-red.json",
      JSON.stringify(
        {
          at: new Date().toISOString(),
          installed_version: "0.5.0",
          first_catalog_page: 30,
          ineligible_matching_variants: 31,
          eligible_later_variant_created: true,
          store_stocked: 9,
          store_reserved: 2,
          expected_available: 7,
          returned_matches: r.data.variants.length,
          eligible_hidden: !found,
          actual_http_status: r.status,
        },
        null,
        2,
      ),
      { flag: "wx" },
    );
    check(
      "genuine installed HTTP red: later eligible store variant hidden after30 ineligible catalog matches",
    );
  } else {
    assert.ok(found, JSON.stringify(r));
    assert.equal(
      r.data.variants.find((v) => v.id === e.variant.id).available_quantity,
      7,
    );
    assert.ok(r.data.variants.length <= 30);
    check(
      "matching variant beyond100 ineligible catalog variants found with native stocked9/reserved2/available7",
    );
    for (const q of [
      e.variant.title,
      e.variant.sku,
      "Later eligible fixture",
    ]) {
      const result = ok(await lookup(q)).variants;
      assert.ok(result.some((v) => v.id === e.variant.id));
      assert.ok(result.length <= 30);
    }
    check(
      "Return search preserves real variant-title/SKU/product-title matching",
    );
    // 101 title-matching products with nonmatching variant titles/SKUs exercise
    // the independent old product-candidate cap, rather than variant-title search.
    const titleTerm = t.prefix + "-product-title";
    for (let i = 0; i < 101; i++)
      await createProduct(titleTerm + " " + String(i).padStart(3, "0"), [
        {
          title: "Unmanaged " + i,
          sku: t.prefix + "-candidate-" + i,
          manage_inventory: false,
        },
      ]);
    const later = await createProduct(titleTerm + " final", [
      {
        title: "Eligible product-title match",
        sku: t.prefix + "-title-eligible",
        manage_inventory: true,
      },
    ]);
    const late = await stock(later);
    assert.equal(
      (
        await db.query(
          "SELECT count(*) FROM product WHERE title LIKE $1 AND id<>$2 AND deleted_at IS NULL",
          [titleTerm + "%", later.id],
        )
      ).rows[0].count,
      "101",
    );
    const titleMatches = ok(await lookup(titleTerm)).variants;
    assert.ok(titleMatches.some((v) => v.id === late.variant.id));
    assert.equal(
      titleMatches.find((v) => v.id === late.variant.id).available_quantity,
      7,
    );
    check(
      "eligible product-title match beyond100 earlier candidate products remains discoverable",
    );
    const limitTerm = t.prefix + "-limit";
    const many = await createProduct(
      "Return result limit",
      Array.from({ length: 31 }, (_, i) => ({
        title: limitTerm + " " + i,
        sku: t.prefix + "-limit-" + i,
        manage_inventory: true,
      })),
    );
    const expanded = ok(
      await request(
        `/admin/products/${many.id}?fields=id,variants.id,variants.title,variants.sku,*variants.inventory_items`,
      ),
    ).product;
    for (const v of expanded.variants) {
      const item = v.inventory_items[0].inventory_item_id;
      ownItems.push(item);
      ok(
        await post(`/admin/inventory-items/${item}/location-levels`, {
          location_id: t.target.id,
          stocked_quantity: 1,
        }),
      );
    }
    const capped = ok(await lookup(limitTerm)).variants;
    assert.equal(capped.length, 30);
    assert.equal(new Set(capped.map((v) => v.id)).size, 30);
    assert.deepEqual(ok(await lookup(limitTerm)).variants, capped);
    check(
      "at most30 eligible displayed matches, deterministic repeated result",
    );
    for (const q of [term, e.variant.sku, "Later eligible fixture"]) {
      const generic = ok(
        await request("/admin/consignment/variants?q=" + encodeURIComponent(q)),
      ).variants;
      assert.ok(generic.length <= 30);
      if (q !== term) assert.ok(generic.some((v) => v.id === e.variant.id));
    }
    assert.equal(
      (
        await request(
          `/admin/consignment/variants?return_store_id=${t.source.id}&q=${term}`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          `/admin/consignment/variants?return_store_id=${t.target.id}`,
          { auth: false },
        )
      ).status,
      401,
    );
    check(
      "generic request/sales lookup preserved; native merchant auth and current consignment-store checks retained",
    );
    await writeFile(
      episode +
        "/preuves/increment-06/" +
        (process.env.CONSIGNMENT_LOOKUP_PROOF ||
          `lookup-sequential-green-${Date.now()}`) +
        ".json",
      JSON.stringify(
        {
          at: new Date().toISOString(),
          checks,
          passed: checks.length,
          actual_installed_http: true,
          synthetic_fixture_only: true,
        },
        null,
        2,
      ),
      { flag: "wx" },
    );
  }
  for (const { id } of (
    await db.query(
      "SELECT id FROM reservation_item WHERE inventory_item_id=ANY($1) AND deleted_at IS NULL",
      [ownItems],
    )
  ).rows)
    ok(await request("/admin/reservations/" + id, { method: "DELETE" }));
  for (const item of ownItems) {
    ok(
      await post(
        `/admin/inventory-items/${item}/location-levels/${t.target.id}`,
        { stocked_quantity: 0 },
      ),
    );
    ok(
      await request(
        `/admin/inventory-items/${item}/location-levels/${t.target.id}`,
        { method: "DELETE" },
      ),
    );
  }
  assert.deepEqual(
    (
      await db.query(
        "SELECT * FROM inventory_level WHERE inventory_item_id<>ALL($1) AND deleted_at IS NULL ORDER BY id",
        [t.variants.map((v) => v.inventory_item_id)],
      )
    ).rows,
    before.filter((l) => !l.deleted_at),
  );
} finally {
  // Native APIs only for owned inventory/product cleanup, including failed assertions.
  const rows = (
    await db.query(
      "SELECT id FROM reservation_item WHERE inventory_item_id=ANY($1) AND deleted_at IS NULL",
      [ownItems],
    )
  ).rows;
  for (const r of rows)
    ok(await request("/admin/reservations/" + r.id, { method: "DELETE" }));
  for (const item of ownItems) {
    if (
      !(
        await db.query(
          "SELECT id FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
          [item, t.target.id],
        )
      ).rows.length
    )
      continue;
    ok(
      await post(
        `/admin/inventory-items/${item}/location-levels/${t.target.id}`,
        { stocked_quantity: 0 },
      ),
    );
    ok(
      await request(
        `/admin/inventory-items/${item}/location-levels/${t.target.id}`,
        { method: "DELETE" },
      ),
    );
  }
  for (const id of products)
    ok(await request("/admin/products/" + id, { method: "DELETE" }));
  await t.cleanup();
}
