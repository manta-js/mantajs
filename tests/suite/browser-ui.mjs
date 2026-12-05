import assert from "node:assert/strict";
export async function choose(page, label, value) {
  const input = page.getByRole("combobox", { name: label, exact: true });
  await input.click();
  await page.getByRole("option", { name: value, exact: true }).click();
}
export async function selectNativeDelivery(page) {
  const detailPath = new URL(page.url()).pathname;
  await page.getByRole("link", { name: "Add shipping", exact: true }).click();
  await page
    .getByRole("button", { name: "Add shipping option", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Add shipping option", exact: true })
    .click();
  await choose(page, "Location", "Synthetic Warehouse");
  await choose(page, "Shipping option", "Demo Free Delivery");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL((u) => u.pathname === detailPath);
  await page.waitForLoadState("networkidle");
}
export async function createNativeDraft(page, base, s, receipt, save) {
  await page.goto(base + "/app/b2b/draft-orders/create");
  await choose(page, "Company", "Company A");
  await page
    .getByRole("textbox", { name: "Contact", exact: true })
    .fill("synthetic-native-create@example.test");
  const address = page.getByRole("combobox", {
    name: "Company address",
    exact: true,
  });
  await address.click();
  await page.getByRole("option").first().click();
  await choose(page, "Region", "Demo EU");
  await choose(page, "Sales Channel", "Synthetic Demo");
  const creating = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/admin/b2b/draft-orders",
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const created = await creating;
  assert.equal(created.status(), 201);
  const id = (await created.json()).draft_order.id;
  await page.waitForURL((u) => u.pathname.endsWith("/b2b/draft-orders/" + id));
  let native = (await s.admin("/admin/b2b/draft-orders/" + id)).draft_order;
  assert.equal(native.email, "synthetic-native-create@example.test");
  receipt.scenarios.push({
    name: "Native Company Draft created through actual Admin form",
    status: "passed",
    draft_id: id,
  });
  save();
  await page.goto(base + "/app/b2b/draft-orders/" + id + "/email");
  await page
    .locator('input[name="email"]')
    .fill("synthetic-native-edit@example.test");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL(/\/b2b\/draft-orders\/[^/]+$/);
  native = (await s.admin("/admin/b2b/draft-orders/" + id)).draft_order;
  assert.equal(native.email, "synthetic-native-edit@example.test");
  await page.reload();
  await page
    .getByText("synthetic-native-edit@example.test", { exact: true })
    .waitFor();
  receipt.scenarios.push({
    name: "Native Draft contact edited through UI and persisted after reload",
    status: "passed",
    draft_id: id,
  });
  save();
}
