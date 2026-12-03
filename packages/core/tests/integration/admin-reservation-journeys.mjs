// Real merchant reservation controls. API calls below are declared synthetic
// prerequisites or persisted-effect checks, never substitutes for tested edits.
export async function runReservationJourneys({ page, base, admin, fixture, check, runId, flavor, assert }) {
  const origin = new URL(base).origin;
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname), "Isolated loopback fixture required");
  const tag = `reservation-${String(runId).replace(/[^a-zA-Z0-9-]/g, "")}-${flavor}`;
  const description = `Reservation ${tag} target`;
  const editedDescription = `Reservation ${tag} edited`;
  const preservedDescription = `Reservation ${tag} preserved`;
  const notes = [];
  let target, sibling, inventoryId, fromLocation, toLocation, toLocationName, orderId, orderBefore;
  const modal = () => page.locator('[role="dialog"]:visible').last();
  const path = id => `/admin/b2b/reservations/${encodeURIComponent(id)}`;
  const read = async id => (await admin(path(id))).reservation;
  const go = route => page.goto(`${origin}/app${route}`);
  const mutation = async (method, endpoint, action) => {
    const [response] = await Promise.all([page.waitForResponse(response => response.request().method() === method && new URL(response.url()).pathname === endpoint), action()]);
    assert.ok(response.ok(), `Real UI ${method} ${endpoint}: HTTP${response.status()}`);
    return response;
  };
  const save = async endpoint => {
    await mutation("POST", endpoint, () => modal().getByRole("button", { name: "Save", exact: true }).click());
    await modal().waitFor({ state: "hidden" });
  };
  const orderView = order => ({
    id: order.id, status: order.status, total: Number(order.total),
    items: order.items.map(row => ({ id: row.id, quantity: Number(row.quantity) })).sort((a, b) => a.id.localeCompare(b.id)),
  });
  const readOrder = async () => (await admin(`/admin/b2b/orders/${orderId}?fields=id,status,is_draft_order,total,*items,*items.variant,*items.variant.inventory_items.inventory`)).order;
  const inventory = async () => (await admin(`/admin/inventory-items/${inventoryId}?fields=id,*location_levels`)).inventory_item;
  const level = (item, locationId) => {
    const found = item.location_levels.find(row => row.location_id === locationId);
    assert.ok(found, `Persisted inventory level at ${locationId}`);
    assert.ok(Number.isFinite(Number(found.stocked_quantity)) && Number.isFinite(Number(found.reserved_quantity)));
    return { stocked: Number(found.stocked_quantity), reserved: Number(found.reserved_quantity) };
  };
  const requirePrepared = () => assert.ok(target?.id && sibling?.id, "RESERVATION-01 must prepare its declared synthetic reservations");
  const siblingUnchanged = async () => {
    const current = await read(sibling.id);
    for (const key of ["id", "line_item_id", "inventory_item_id", "location_id", "quantity", "description"])
      assert.equal(current[key], sibling[key], `Unrelated reservation ${key} preserved`);
  };
  const detail = async () => {
    requirePrepared();
    await go(`/b2b/reservations/${target.id}`);
    await page.getByRole("button", { name: "Edit reservation", exact: true }).waitFor();
  };

  await check("RESERVATION-01", async () => {
    orderId = fixture.ui_fixture?.order_id;
    assert.ok(orderId && fixture.variant_id, "Confirmed synthetic Company order and managed variant fixture required");
    const order = await readOrder();
    assert.equal(order.is_draft_order, false);
    assert.notEqual(order.status, "canceled");
    orderBefore = orderView(order);
    const line = order.items.find(row => row.variant_id === fixture.variant_id);
    assert.ok(line, "Fixture variant must be an actual Company order line");
    inventoryId = line.variant?.inventory_items?.[0]?.inventory?.id || line.variant?.inventory_items?.[0]?.inventory_item_id;
    assert.ok(inventoryId, "Real managed inventory item required");
    let item = await inventory();
    const available = item.location_levels.find(row => Number(row.available_quantity) >= 5);
    assert.ok(available, "Fixture requires stock for three declared reservations units and normal editing");
    fromLocation = available.location_id;
    // A second real level makes the offered Location editor meaningful even
    // when the bootstrap has only one stock location. This is setup, not UI proof.
    const location = (await admin("/admin/stock-locations", "POST", { name: `Reservation location ${tag}` })).stock_location;
    toLocation = location.id;
    toLocationName = location.name;
    await admin(`/admin/inventory-items/${inventoryId}/location-levels`, "POST", { location_id: toLocation, stocked_quantity: 20 });
    target = (await admin("/admin/b2b/reservations", "POST", { line_item_id: line.id, inventory_item_id: inventoryId, location_id: fromLocation, quantity: 1, description })).reservation;
    sibling = (await admin("/admin/b2b/reservations", "POST", { line_item_id: line.id, inventory_item_id: inventoryId, location_id: fromLocation, quantity: 2, description: preservedDescription })).reservation;
    notes.push({ precondition: "Native API creates two synthetic Company-line reservations and a separate stocked location level; no reservation creation UI is claimed", order_id: orderId, line_item_id: line.id, inventory_item_id: inventoryId, target_id: target.id, preserved_id: sibling.id, location_id: toLocation });
    await go("/b2b/reservations");
    const search = page.getByPlaceholder("Search reservations", { exact: true });
    const searched = page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === "GET" && url.pathname === "/admin/b2b/reservations" && url.searchParams.get("q") === tag;
    });
    await search.fill(tag);
    const response = await searched;
    assert.equal(response.status(), 200);
    const listing = await response.json();
    assert.equal(listing.count, 2);
    assert.deepEqual(new Set(listing.reservations.map(row => row.id)), new Set([target.id, sibling.id]));
    await page.getByRole("row").filter({ hasText: description }).waitFor();
    const table = page.getByRole("heading", { name: "Reservations", exact: true }).locator("xpath=ancestor::div[.//table][1]");
    await table.locator('button[aria-haspopup="menu"]').click();
    const sorted = page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === "GET" && url.pathname === "/admin/b2b/reservations" && url.searchParams.get("q") === tag && url.searchParams.get("order")?.replace(/^-/, "") === "quantity";
    });
    await page.getByRole("menuitemradio", { name: "Quantity", exact: true }).press("Enter");
    const sortResponse = await sorted;
    assert.equal(sortResponse.status(), 200);
    const result = await sortResponse.json();
    const values = result.reservations.map(row => Number(row.quantity));
    const descending = new URL(sortResponse.url()).searchParams.get("order").startsWith("-");
    assert.deepEqual(values, [...values].sort((a, b) => descending ? b - a : a - b));
    await page.keyboard.press("Escape");
    const row = page.getByRole("row").filter({ hasText: description });
    await row.getByRole("link").click();
    await page.waitForURL(url => url.pathname === `/app/b2b/reservations/${target.id}`);
    await page.getByRole("button", { name: "Edit reservation", exact: true }).waitFor();
    await page.reload();
    await page.getByText(description, { exact: true }).waitFor();
    assert.equal((await read(target.id)).line_item_id, line.id);
    const personal = (await admin(`/admin/reservations?line_item_id=${line.id}&limit=100`)).reservations;
    assert.ok(!personal.some(row => row.id === target.id || row.id === sibling.id), "Company reservations stay outside the native B2C collection");
    return { reservation_id: target.id, preserved_id: sibling.id, order_id: orderId, setup: notes[0] };
  });

  await check("RESERVATION-02", async () => {
    await detail();
    const before = await inventory();
    const oldFrom = level(before, fromLocation), oldTo = level(before, toLocation);
    await page.getByRole("button", { name: "Edit reservation", exact: true }).click();
    const location = modal().locator("#reservation-location");
    await location.waitFor();
    await page.waitForFunction(() => { const trigger = document.querySelector("#reservation-location"); return trigger && !trigger.disabled; });
    await location.click();
    await page.getByRole("option", { name: toLocationName, exact: true }).click();
    await modal().locator("#reservation-quantity").fill("2");
    await modal().locator("#reservation-description").fill(editedDescription);
    await save(path(target.id));
    await page.reload();
    await page.getByText(editedDescription, { exact: true }).waitFor();
    const persisted = await read(target.id);
    assert.equal(Number(persisted.quantity), 2);
    assert.equal(persisted.location_id, toLocation);
    assert.equal(persisted.description, editedDescription);
    assert.equal(persisted.line_item_id, target.line_item_id);
    assert.equal(persisted.inventory_item_id, inventoryId);
    const after = await inventory();
    assert.deepEqual(level(after, fromLocation), { stocked: oldFrom.stocked, reserved: oldFrom.reserved - 1 });
    assert.deepEqual(level(after, toLocation), { stocked: oldTo.stocked, reserved: oldTo.reserved + 2 });
    await siblingUnchanged();
    return { reservation_id: target.id, quantity: 2, location_changed: true, description: editedDescription };
  });

  await check("RESERVATION-03", async () => {
    await detail();
    const before = await read(target.id);
    await page.getByRole("button", { name: "Edit metadata", exact: true }).click();
    await modal().locator("#reservation-metadata").fill("[]");
    await modal().getByRole("button", { name: "Save", exact: true }).click();
    await modal().getByRole("alert").filter({ hasText: "Enter a JSON object" }).waitFor();
    assert.deepEqual((await read(target.id)).metadata, before.metadata);
    await modal().locator("#reservation-metadata").fill(JSON.stringify({ journey: tag, kind: "merchant-reservation" }));
    await save(path(target.id));
    await page.reload();
    await page.locator("pre").filter({ hasText: tag }).waitFor();
    const persisted = await read(target.id);
    assert.equal(persisted.metadata.journey, tag);
    for (const key of ["location_id", "inventory_item_id", "line_item_id", "quantity", "description"])
      assert.equal(persisted[key], before[key], `Metadata edit preserves ${key}`);
    await siblingUnchanged();
    return { reservation_id: target.id, invalid_json_rejected: true, corrected_metadata_persisted: true };
  });

  await check("RESERVATION-04", async () => {
    await detail();
    const before = await read(target.id);
    const stockBefore = await inventory();
    await page.getByRole("button", { name: "Delete reservation", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal((await read(target.id)).id, target.id, "Cancel preserves reservation");
    await page.getByRole("button", { name: "Delete reservation", exact: true }).click();
    await mutation("DELETE", path(target.id), () => page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click());
    await page.waitForURL(url => url.pathname === "/app/b2b/reservations");
    const remaining = (await admin(`/admin/b2b/reservations?line_item_id=${target.line_item_id}&limit=100`)).reservations;
    assert.ok(!remaining.some(row => row.id === target.id));
    await siblingUnchanged();
    assert.deepEqual(orderView(await readOrder()), orderBefore, "Deleting a reservation must not change its Company order or lines");
    const after = await inventory();
    assert.equal(after.id, inventoryId, "Reservation deletion preserves the catalogue inventory item");
    const prior = level(stockBefore, before.location_id);
    assert.deepEqual(level(after, before.location_id), { stocked: prior.stocked, reserved: prior.reserved - Number(before.quantity) });
    assert.deepEqual(level(after, fromLocation), level(stockBefore, fromLocation), "The unrelated reservation allocation remains intact");
    return { deleted_id: target.id, preserved_id: sibling.id, order_id: orderId, stock_released: Number(before.quantity), inventory_item_preserved: after.id === inventoryId };
  });
  return notes;
}
