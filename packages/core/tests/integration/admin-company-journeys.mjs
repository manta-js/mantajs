/** Actual merchant UI actions. The runner owns login, captures and both installs. */
export async function runCompanyJourneys({ page, base, admin, fixture, check, runId, flavor, assert }) {
  const origin = base.replace(/\/$/, "");
  const tag = `${runId}-${flavor}`.replace(/[^a-zA-Z0-9-]/g, "").toLowerCase();
  const name = `Journey ${tag}`;
  const email = `buyer-${tag}@example.test`;
  let companyId, buyerId, groupId, shippingId, personalAddressId;
  let companyName = name;
  let groupName = `Group ${tag}`;
  const dialog = () => page.locator('[role="dialog"], [role="alertdialog"]').last();
  const go = path => page.goto(`${origin}/app${path}`);
  const persist = async (read, predicate, description) => {
    let last;
    for (let i = 0; i < 50; i++) {
      last = await read();
      if (predicate(last)) return last;
      await page.waitForTimeout(250);
    }
    assert.fail(`Persisted state did not match: ${description}`);
  };
  const requireCompany = () => assert.ok(companyId, "Company UI creation must succeed first");
  const requireBuyer = () => assert.ok(buyerId, "Buyer UI creation must succeed first");
  async function country(prefix) {
    const field = page.locator(`#${prefix}-country_code`);
    await field.fill("France");
    await page.getByRole("option", { name: "France", exact: true }).click();
  }
  async function fillAddress(prefix, addressName, street) {
    if (addressName !== undefined) await page.locator(`#${prefix}-label`).fill(addressName);
    await page.locator(`#${prefix}-address_1`).fill(street);
    await page.locator(`#${prefix}-postal_code`).fill("75002");
    await page.locator(`#${prefix}-city`).fill("Paris");
    await country(prefix);
  }
  async function companyAction(action, id = companyId, title = companyName) {
    assert.ok(id); await go(`/b2b/companies/${id}`);
    const heading = page.getByRole("heading", { name: title, exact: true });
    await heading.waitFor();
    await heading.locator("..").locator("..").locator('button[aria-haspopup="menu"]').click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  }
  async function rowAction(text, action) {
    const row = page.getByRole("row").filter({ hasText: text });
    await row.locator('button[aria-haspopup="menu"]').click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  }
  async function save() {
    const current = dialog();
    await current.getByRole("button", { name: "Save", exact: true }).click();
    await current.waitFor({ state: "hidden" });
  }
  const responseFor = (path, predicate = () => true, method = "GET") => page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === path && response.request().method() === method && predicate(url);
  });
  async function searchRemote(input, path, text) {
    const received = responseFor(path, url => url.searchParams.get("q") === text);
    await input.fill(text);
    const response = await received;
    assert.equal(response.status(), 200, "Remote search must complete successfully before selection");
    return response.json();
  }
  async function selectKeyboard(input, path, query, label = query) {
    await searchRemote(input, path, query);
    const option = page.getByRole("option", { name: label, exact: true });
    await option.waitFor();
    const expectedActive = await option.getAttribute("id");
    assert.ok(expectedActive, "Native option has an accessible identity");
    const limit = await page.getByRole("option").count() + 1;
    for (let step = 0; step < limit && await input.getAttribute("aria-activedescendant") !== expectedActive; step++) {
      await input.press("ArrowDown");
    }
    assert.equal(await input.getAttribute("aria-activedescendant"), expectedActive, "Keyboard must activate the requested option, not advance past autoSelect");
    await input.press("Enter");
  }
  async function associate(customerEmail) {
    await page.getByRole("button", { name: "Add existing customers", exact: true }).click();
    const combo = dialog().getByRole("combobox", { name: "Customer", exact: true });
    await selectKeyboard(combo, `/admin/b2b/companies/${companyId}/buyer-candidates`, customerEmail);
    const saved = responseFor(`/admin/b2b/companies/${companyId}/buyers`, () => true, "POST");
    await dialog().getByRole("button", { name: "Add customer", exact: true }).click();
    const response = await saved;
    assert.equal(response.status(), 201);
    assert.equal(response.request().postDataJSON().customer_id, fixture.customer_ids.alice, "The UI must submit the intended native customer ID");
    assert.equal((await response.json()).buyer.customer_id, fixture.customer_ids.alice);
    await dialog().waitFor({ state: "hidden" });
  }
  async function storeAccess(id) {
    assert.ok(fixture.customer_tokens?.alice, "Authenticated Alice token required");
    const response = await page.request.get(`${origin}/store/b2b/companies/${id}`, {
      headers: { authorization: `Bearer ${fixture.customer_tokens.alice}`, "x-publishable-api-key": fixture.publishable_key },
    });
    return response.status();
  }

  await check("COMPANY-01", async () => {
    await go("/b2b/companies/create");
    const heading = page.getByRole("heading", { name: "Create company", exact: true });
    await heading.waitFor();
    const font = await heading.evaluate(el => getComputedStyle(el).fontFamily);
    assert.ok(!/Times New Roman/i.test(font) && !/^serif$/i.test(font), `Native heading font expected, received ${font}`);
    await page.getByRole("button", { name: "Create company", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Enter the company name" }).waitFor();
    await page.locator("#company-name").fill(name);
    await page.locator("#company-slug").fill(`company-${tag}`);
    await fillAddress("billing", undefined, "12 rue du Test");
    await page.getByRole("button", { name: "Create company", exact: true }).click();
    await page.waitForURL(/\/b2b\/companies\/(?!create)[^/?]+/);
    companyId = new URL(page.url()).pathname.split("/").at(-1);
    const persisted = await admin(`/admin/b2b/companies/${companyId}`);
    assert.equal(persisted.company.name, name);
    assert.equal((await admin(`/admin/b2b/companies/${companyId}/billing-address`)).address.address_1, "12 rue du Test");
    fixture.ui_company = { id: companyId, name, currency_code: persisted.company.currency_code, shipping_address_ids: [], billing_address_id: (await admin(`/admin/b2b/companies/${companyId}/billing-address`)).address.id };
    await page.reload(); await page.getByRole("heading", { name, exact: true }).waitFor();
    return { company_id: companyId };
  });
  await check("COMPANY-02", async () => {
    requireCompany(); await companyAction("Edit company");
    const currency = (await admin(`/admin/b2b/companies/${companyId}`)).company.currency_code;
    companyName = `${name} edited`;
    await page.locator("#edit-company-name").fill(companyName);
    await page.locator("#edit-company-slug").fill(`edited-${tag}`);
    const supported = (await admin("/admin/stores?fields=*supported_currencies")).stores[0].supported_currencies;
    const alternate = supported.find(c => c.currency_code !== currency)?.currency_code || currency;
    await page.locator("#edit-company-currency").click();
    await page.getByRole("option", { name: alternate.toUpperCase(), exact: true }).click();
    await save(); await page.reload(); await page.getByRole("heading", { name: companyName, exact: true }).waitFor();
    const persisted = (await admin(`/admin/b2b/companies/${companyId}`)).company;
    assert.equal(persisted.name, companyName); assert.equal(persisted.slug, `edited-${tag}`); assert.equal(persisted.currency_code, alternate);
    await companyAction("Edit company");
    await page.locator("#edit-company-currency").click();
    await page.getByRole("option", { name: currency.toUpperCase(), exact: true }).click(); await save();
    assert.equal((await admin(`/admin/b2b/companies/${companyId}`)).company.currency_code, currency);
    fixture.ui_company.name = companyName;
  });
  await check("COMPANY-03", async () => {
    requireCompany(); await go("/b2b/companies");
    const search = page.getByPlaceholder("Search companies");
    await searchRemote(search, "/admin/b2b/companies", companyName);
    await page.getByRole("link", { name: companyName, exact: true }).waitFor();
    assert.equal(await page.getByRole("link", { name: companyName, exact: true }).count(), 1);
    const table = page.getByRole("heading", { name: "Companies", exact: true }).locator("..").locator("..").locator("..");
    await table.locator('button[aria-haspopup="menu"]').nth(1).click();
    const sorted = responseFor("/admin/b2b/companies", url => url.searchParams.get("order")?.replace(/^-/, "") === "name");
    await page.getByRole("menuitemradio", { name: "Company", exact: true }).press("Enter");
    assert.equal((await sorted).status(), 200);
    await page.keyboard.press("Escape");
    await table.locator('button[aria-haspopup="menu"]').nth(1).click();
    const ascending = page.getByRole("menuitemradio", { name: "A-Z", exact: true });
    if (await ascending.getAttribute("aria-checked") !== "true") {
      const reordered = responseFor("/admin/b2b/companies", url => url.searchParams.get("order") === "name");
      await ascending.press("Enter");
      assert.equal((await reordered).status(), 200);
    }
    await page.keyboard.press("Escape");
    await table.locator('button[aria-haspopup="menu"]').first().click();
    await page.getByRole("menuitem", { name: "Status", exact: true }).click();
    await page.locator('button[role="listitem"]').filter({ hasText: /^Active$/ }).click(); await page.keyboard.press("Escape");
    await page.getByRole("link", { name: companyName, exact: true }).waitFor();
    await page.getByRole("button", { name: "Clear all", exact: true }).click();
    // Email-shaped queries deliberately skip the directory's fuzzy-name fallback.
    const empty = await searchRemote(search, "/admin/b2b/companies", `absent-${tag}@example.test`);
    assert.equal(empty.count, 0); assert.equal(empty.companies.length, 0);
    await page.getByText(/No results|No companies|No records/i).first().waitFor();
    await search.fill(companyName); await page.getByRole("link", { name: companyName, exact: true }).waitFor();
  });
  await check("COMPANY-04", async () => {
    requireCompany(); await go(`/b2b/companies/${companyId}`);
    const before = (await admin(`/admin/b2b/companies/${companyId}/billing-address`)).address;
    await page.getByRole("button", { name: "Edit billing address", exact: true }).click();
    await page.locator("#edit-address-address_1").fill("14 rue de la Facture"); await save();
    const after = (await admin(`/admin/b2b/companies/${companyId}/billing-address`)).address;
    assert.equal(after.id, before.id); assert.equal(after.address_1, "14 rue de la Facture");
    await page.reload(); await page.getByText("14 rue de la Facture", { exact: true }).waitFor();
  });
  await check("COMPANY-05", async () => {
    requireCompany(); await go(`/b2b/companies/${companyId}`);
    await page.getByRole("button", { name: "Add address", exact: true }).click();
    await fillAddress("edit-address", `Warehouse ${tag}`, "16 rue de Livraison"); await save();
    const addresses = (await admin(`/admin/b2b/companies/${companyId}/addresses?kind=shipping`)).addresses;
    shippingId = addresses.find(a => a.label === `Warehouse ${tag}`)?.id; assert.ok(shippingId);
    fixture.ui_company.shipping_address_ids.push(shippingId);
    await page.reload(); await page.getByRole("row").filter({ hasText: `Warehouse ${tag}` }).waitFor();
    // A second actual UI-created choice supports the root draft selector journey.
    await page.getByRole("button", { name: "Add address", exact: true }).click();
    await fillAddress("edit-address", `Secondary ${tag}`, "18 rue de Livraison"); await save();
    await page.getByRole("button", { name: "Add address", exact: true }).click();
    await fillAddress("edit-address", `Third ${tag}`, "19 rue de Livraison"); await save();
    fixture.ui_company.shipping_address_ids = (await admin(`/admin/b2b/companies/${companyId}/addresses?kind=shipping`)).addresses.map(a => a.id);
  });
  await check("COMPANY-06", async () => {
    requireCompany(); assert.ok(shippingId); await go(`/b2b/companies/${companyId}`);
    await rowAction(`Warehouse ${tag}`, "Edit address");
    await page.locator("#edit-address-address_1").fill("20 rue de Livraison"); await save();
    const address = (await admin(`/admin/b2b/companies/${companyId}/addresses?kind=shipping`)).addresses.find(a => a.id === shippingId);
    assert.equal(address.address_1, "20 rue de Livraison");
    await page.reload(); await page.getByRole("row").filter({ hasText: `Warehouse ${tag}` }).filter({ hasText: "20 rue de Livraison" }).waitFor();
  });
  // COMPANY-07 is played by the root draft journey using fixture.ui_company.
  await check("COMPANY-08", async () => {
    requireCompany(); assert.ok(shippingId); await go(`/b2b/companies/${companyId}`);
    await rowAction(`Warehouse ${tag}`, "Delete address");
    await dialog().getByRole("button", { name: "Cancel", exact: true }).click();
    assert.ok((await admin(`/admin/b2b/companies/${companyId}/addresses?kind=shipping`)).addresses.some(a => a.id === shippingId));
    await rowAction(`Warehouse ${tag}`, "Delete address");
    await dialog().getByRole("button", { name: "Remove", exact: true }).click();
    await persist(() => admin(`/admin/b2b/companies/${companyId}/addresses?kind=shipping`), data => !data.addresses.some(a => a.id === shippingId), "shipping deletion");
    await page.reload(); assert.equal(await page.getByRole("row").filter({ hasText: `Warehouse ${tag}` }).count(), 0);
    fixture.ui_company.shipping_address_ids = (await admin(`/admin/b2b/companies/${companyId}/addresses?kind=shipping`)).addresses.map(a => a.id);
  });
  await check("COMPANY-09", async () => {
    const id = fixture.company_ids.A;
    const company = (await admin(`/admin/b2b/companies/${id}`)).company;
    assert.equal(await storeAccess(id), 200);
    try {
      await companyAction("Suspend company", id, company.name);
      await dialog().getByRole("button", { name: "Suspend", exact: true }).click();
      await persist(() => admin(`/admin/b2b/companies/${id}`), data => data.company.status === "suspended", "suspended company");
      await page.reload(); await page.getByText("Suspended", { exact: true }).waitFor(); assert.equal(await storeAccess(id), 403);
      await companyAction("Activate company", id, company.name);
      await dialog().getByRole("button", { name: "Activate", exact: true }).click();
      await persist(() => admin(`/admin/b2b/companies/${id}`), data => data.company.status === "active", "reactivated company");
      await page.reload(); await page.getByText("Active", { exact: true }).waitFor(); assert.equal(await storeAccess(id), 200);
    } finally {
      // Cleanup only: a failed UI test must not break subsequent commerce checks.
      if ((await admin(`/admin/b2b/companies/${id}`)).company.status !== "active") await admin(`/admin/b2b/companies/${id}`, "POST", { status: "active" });
    }
  });
  await check("BUYER-01", async () => {
    requireCompany(); await go(`/b2b/companies/${companyId}`);
    await page.getByRole("button", { name: "Create buyer", exact: true }).click();
    await page.locator("#buyer-email").fill(email); await page.locator("#buyer-first_name").fill("Journey");
    await page.locator("#buyer-last_name").fill(tag); await page.locator("#buyer-phone").fill("+33123456789");
    await dialog().getByRole("button", { name: "Create buyer", exact: true }).click(); await dialog().waitFor({ state: "hidden" });
    const buyers = (await admin(`/admin/b2b/companies/${companyId}/buyers`)).buyers;
    buyerId = buyers.find(b => b.customer?.email === email)?.customer_id; assert.ok(buyerId);
    assert.equal(buyers.filter(b => b.customer?.email === email).length, 1);
    await page.reload(); await page.getByRole("row").filter({ hasText: email }).waitFor();
    fixture.ui_company.buyer_id = buyerId;
    assert.equal(buyers.find(b => b.customer_id === buyerId).customer.has_account, false);
    await page.getByRole("row").filter({ hasText: email }).getByRole("cell", { name: "No store account", exact: true }).waitFor();
  });
  await check("BUYER-02", async () => {
    requireCompany(); requireBuyer(); await go(`/b2b/companies/${companyId}`);
    await page.getByRole("button", { name: "Create buyer", exact: true }).click(); await page.locator("#buyer-email").fill(email.toUpperCase());
    const duplicateResponse = responseFor(`/admin/b2b/companies/${companyId}/buyers/create`, () => true, "POST");
    await dialog().getByRole("button", { name: "Create buyer", exact: true }).click();
    const rejected = await duplicateResponse;
    assert.equal(rejected.status(), 422, "Native Medusa maps duplicate_error to HTTP422");
    assert.equal((await rejected.json()).type, "duplicate_error");
    await dialog().getByRole("alert").filter({ hasText: "existing customer" }).waitFor();
    assert.equal((await admin(`/admin/b2b/companies/${companyId}/buyers`)).buyers.filter(b => b.customer?.email === email).length, 1);
    const candidates = await admin(`/admin/b2b/companies/${companyId}/buyer-candidates?q=${encodeURIComponent(email)}`);
    assert.equal(candidates.customers.filter(c => c.email?.toLowerCase() === email).length, 0, "No orphan duplicate customer remains available to attach");
    await dialog().getByRole("button", { name: "Cancel", exact: true }).click();
  });
  let aliceEmail;
  await check("BUYER-03", async () => {
    requireCompany(); const alice = (await admin(`/admin/b2b/buyers/${fixture.customer_ids.alice}`)).customer; aliceEmail = alice.email;
    await go(`/b2b/companies/${companyId}`); await associate(aliceEmail);
    const rows = (await admin(`/admin/b2b/companies/${companyId}/buyers`)).buyers;
    assert.equal(rows.filter(b => b.customer_id === fixture.customer_ids.alice).length, 1);
    await page.reload(); await page.getByRole("row").filter({ hasText: aliceEmail }).waitFor();
    assert.equal(rows.find(b => b.customer_id === fixture.customer_ids.alice).customer.has_account, true);
    await page.getByRole("row").filter({ hasText: aliceEmail }).getByRole("cell", { name: "Registered", exact: true }).waitFor();
  });
  await check("BUYER-04", async () => {
    requireCompany(); assert.ok(aliceEmail); await go(`/b2b/companies/${companyId}`); assert.equal(await storeAccess(companyId), 200);
    await rowAction(aliceEmail, "Remove buyer"); await dialog().getByRole("button", { name: "Remove", exact: true }).click();
    await persist(() => admin(`/admin/b2b/companies/${companyId}/buyers`), data => !data.buyers.some(b => b.customer_id === fixture.customer_ids.alice), "membership revoked");
    assert.equal(await storeAccess(companyId), 403); await page.reload();
    await associate(aliceEmail); assert.equal(await storeAccess(companyId), 200);
    fixture.ui_boundary ??= {};
    fixture.ui_boundary.buyer_revocation = { refused_status: 403, restored_status: 200 };
    await page.reload(); await page.getByRole("row").filter({ hasText: aliceEmail }).waitFor();
  });
  await check("BUYER-05", async () => {
    requireBuyer(); await go("/b2b/buyers"); await page.getByPlaceholder("Search buyers").fill(email);
    const row = page.getByRole("row").filter({ hasText: email }); await row.waitFor(); assert.equal(await row.count(), 1);
    await row.getByRole("link", { name: companyName, exact: true }).waitFor();
  });
  await check("BUYER-06", async () => {
    requireBuyer(); await go(`/b2b/buyers/${buyerId}`); await page.getByRole("button", { name: "Edit buyer", exact: true }).click();
    await page.locator("#buyer-first_name").fill("Updated"); await page.locator("#buyer-last_name").fill("Buyer");
    await page.locator("#buyer-phone").fill("+33198765432"); await save();
    const customer = (await admin(`/admin/b2b/buyers/${buyerId}`)).customer;
    assert.equal(customer.first_name, "Updated"); assert.equal(customer.last_name, "Buyer"); assert.equal(customer.phone, "+33198765432");
    await page.reload(); await page.getByRole("heading", { name: "Updated Buyer", exact: true }).waitFor();
  });
  await check("BUYER-07", async () => {
    requireBuyer(); const billing = (await admin(`/admin/b2b/companies/${companyId}/billing-address`)).address;
    await go(`/b2b/buyers/${buyerId}`); await page.getByRole("button", { name: "Add address", exact: true }).click();
    await fillAddress("buyer-address", `Home ${tag}`, "24 rue Personnelle");
    await dialog().getByRole("checkbox", { name: "Default shipping address" }).check();
    await dialog().getByRole("checkbox", { name: "Default billing address" }).check(); await save();
    let addresses = (await admin(`/admin/b2b/buyers/${buyerId}/addresses?fields=${encodeURIComponent("+is_default_shipping,+is_default_billing")}`)).addresses;
    personalAddressId = addresses.find(a => a.address_name === `Home ${tag}`)?.id; assert.ok(personalAddressId);
    assert.equal(addresses.find(a => a.id === personalAddressId).is_default_shipping, true);
    assert.equal(addresses.find(a => a.id === personalAddressId).is_default_billing, true);
    await page.reload(); await page.getByRole("button", { name: "Edit address", exact: true }).click();
    assert.equal(await dialog().getByRole("checkbox", { name: "Default shipping address" }).isChecked(), true, "Reopening an address must preserve its persisted default shipping flag");
    assert.equal(await dialog().getByRole("checkbox", { name: "Default billing address" }).isChecked(), true, "Reopening an address must preserve its persisted default billing flag");
    await page.locator("#buyer-address-address_1").fill("26 rue Personnelle"); await save();
    addresses = (await admin(`/admin/b2b/buyers/${buyerId}/addresses?fields=${encodeURIComponent("+is_default_shipping,+is_default_billing")}`)).addresses; assert.equal(addresses.find(a => a.id === personalAddressId).address_1, "26 rue Personnelle");
    assert.equal(addresses.find(a => a.id === personalAddressId).is_default_shipping, true, "Editing an address must not reset its default shipping flag");
    assert.equal(addresses.find(a => a.id === personalAddressId).is_default_billing, true, "Editing an address must not reset its default billing flag");
    await page.reload(); await page.getByRole("button", { name: "Remove address", exact: true }).click();
    await dialog().getByRole("button", { name: /Confirm|Remove/ }).click();
    await persist(() => admin(`/admin/b2b/buyers/${buyerId}/addresses?fields=${encodeURIComponent("+is_default_shipping,+is_default_billing")}`), data => !data.addresses.some(a => a.id === personalAddressId), "personal address removed");
    assert.deepEqual((await admin(`/admin/b2b/companies/${companyId}/billing-address`)).address, billing);
  });
  await check("BUYER-08", async () => {
    requireBuyer(); await go(`/b2b/buyers/${buyerId}`); await page.getByRole("button", { name: "Edit metadata", exact: true }).click();
    await page.locator("#buyer-metadata").fill("{invalid"); await dialog().getByRole("button", { name: "Save", exact: true }).click();
    await dialog().getByRole("alert").waitFor(); await page.locator("#buyer-metadata").fill(JSON.stringify({ journey: tag })); await save();
    assert.equal((await admin(`/admin/b2b/buyers/${buyerId}`)).customer.metadata.journey, tag);
    await page.reload(); await page.locator("pre").filter({ hasText: tag }).waitFor();
  });
  await check("BUYER-09", async () => {
    const { customer } = await admin("/admin/customers", "POST", { email: `widget-${tag}@example.test`, first_name: "Widget", last_name: "Check" });
    await go(`/customers/${customer.id}`); await page.getByText(customer.email, { exact: true }).first().waitFor();
    assert.equal(await page.getByText(/Company memberships|This customer is a person|No active company memberships/).count(), 0);
  });
  await check("GROUP-01", async () => {
    await go("/b2b/company-groups"); await page.getByRole("button", { name: "Create company group", exact: true }).click();
    await dialog().getByRole("button", { name: "Create company group", exact: true }).click();
    assert.equal(await page.locator("#company-group-name").evaluate(el => el.validity.valid), false);
    await page.locator("#company-group-name").fill(groupName); await page.locator("#company-group-description").fill(`Audience ${tag}`);
    await dialog().getByRole("button", { name: "Create company group", exact: true }).click();
    await page.waitForURL(/\/b2b\/company-groups\/[^/?]+/); groupId = new URL(page.url()).pathname.split("/").at(-1);
    const group = (await admin(`/admin/b2b/company-groups/${groupId}`)).company_group;
    assert.equal(group.name, groupName); assert.equal(group.description, `Audience ${tag}`);
    await page.reload(); await page.getByRole("heading", { name: groupName, exact: true }).waitFor();
  });
  await check("GROUP-02", async () => {
    assert.ok(groupId); await go(`/b2b/company-groups/${groupId}`); await page.getByRole("button", { name: "Edit", exact: true }).click();
    groupName += " edited"; await page.locator("#company-group-name").fill(groupName); await page.locator("#company-group-description").fill("Edited audience");
    await dialog().getByRole("button", { name: "Save", exact: true }).click(); await dialog().waitFor({ state: "hidden" });
    assert.equal((await admin(`/admin/b2b/company-groups/${groupId}`)).company_group.name, groupName);
    await page.reload(); await page.getByRole("heading", { name: groupName, exact: true }).waitFor();
  });
  await check("GROUP-03", async () => {
    assert.ok(groupId); requireCompany();
    // Synthetic API fixtures only; the tested group membership is added by UI.
    const beyondFirst = await admin("/admin/b2b/companies", "POST", { name: `Distant target ${tag}`, slug: `distant-${tag}`, currency_code: "eur" });
    for (let i = 0; i < 12; i++) await admin("/admin/b2b/companies", "POST", { name: `Picker filler ${tag} ${i}`, slug: `picker-${tag}-${i}`, currency_code: "eur" });
    await persist(() => admin("/admin/b2b/companies?limit=10"), data => data.count >= 13 && !data.companies.some(c => c.id === beyondFirst.company.id), "target beyond first selector page");
    fixture.ui_company.group_target_id = beyondFirst.company.id;
    await go(`/b2b/company-groups/${groupId}`); await page.getByRole("button", { name: "Add companies", exact: true }).click();
    const combo = dialog().getByRole("combobox", { name: "Companies", exact: true });
    await selectKeyboard(combo, "/admin/b2b/companies", beyondFirst.company.name);
    await dialog().getByRole("button", { name: `Remove ${beyondFirst.company.name}`, exact: true }).waitFor();
    await selectKeyboard(combo, "/admin/b2b/companies", companyName);
    await dialog().getByRole("button", { name: `Remove ${companyName}`, exact: true }).waitFor();
    await dialog().getByRole("button", { name: `Remove ${beyondFirst.company.name}`, exact: true }).waitFor();
    await combo.press("Escape");
    await dialog().getByRole("button", { name: "Add selected companies", exact: true }).click(); await dialog().waitFor({ state: "hidden" });
    const members = (await admin(`/admin/b2b/company-groups/${groupId}/companies`)).companies;
    assert.ok(members.some(c => c.id === companyId)); assert.ok(members.some(c => c.id === beyondFirst.company.id));
    await page.reload(); await page.getByRole("row").filter({ hasText: companyName }).waitFor(); await page.getByRole("row").filter({ hasText: beyondFirst.company.name }).waitFor();
  });
  await check("GROUP-04", async () => {
    assert.ok(groupId); requireCompany(); await go(`/b2b/company-groups/${groupId}`);
    const row = page.getByRole("row").filter({ hasText: companyName });
    await row.getByRole("button", { name: "Remove", exact: true }).click();
    await dialog().getByRole("button", { name: "Cancel", exact: true }).click();
    assert.ok((await admin(`/admin/b2b/company-groups/${groupId}/companies`)).companies.some(c => c.id === companyId));
    await row.getByRole("button", { name: "Remove", exact: true }).click(); await dialog().getByRole("button", { name: "Remove", exact: true }).click();
    await persist(() => admin(`/admin/b2b/company-groups/${groupId}/companies`), data => !data.companies.some(c => c.id === companyId), "group member removed");
    assert.equal((await admin(`/admin/b2b/companies/${companyId}`)).company.id, companyId);
    await page.reload(); assert.equal(await page.getByRole("row").filter({ hasText: companyName }).count(), 0);
  });
  await check("GROUP-05", async () => {
    assert.ok(groupId); await go(`/b2b/company-groups/${groupId}`);
    await page.getByRole("button", { name: "Delete", exact: true }).click(); await dialog().getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal((await admin(`/admin/b2b/company-groups/${groupId}`)).company_group.id, groupId);
    await page.getByRole("button", { name: "Delete", exact: true }).click(); await dialog().getByRole("button", { name: "Delete", exact: true }).click();
    await page.waitForURL(/\/b2b\/company-groups$/);
    assert.equal((await admin(`/admin/b2b/company-groups?q=${encodeURIComponent(groupName)}`)).company_groups.some(g => g.id === groupId), false);
    assert.equal((await admin(`/admin/b2b/companies/${fixture.ui_company.group_target_id}`)).company.id, fixture.ui_company.group_target_id);
    await page.reload();
  });
}
