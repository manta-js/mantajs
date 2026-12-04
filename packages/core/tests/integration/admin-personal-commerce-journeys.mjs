// Real B2C regression journeys for native forms shared with the B2B adapter.
// The runner owns login, servers, screenshots and browser/network diagnostics.
export async function runPersonalCommerceJourneys({ page, base, admin, fixture, check, runId, flavor, assert }) {
  const ui = `${base.replace(/\/$/, "")}/app`
  const tag = `${String(runId).replace(/[^a-zA-Z0-9]/g, "").slice(-16)}-${flavor}-${Date.now().toString(36)}`
  const email = `personal-${tag}@example.test`
  const groupName = `Personal group ${tag}`
  const title = `Personal price ${tag}`
  const code = `PERSONAL-${tag}`.toUpperCase()
  const campaignName = `Personal campaign ${tag}`
  const resources = { carts: [] }
  const preconditions = []
  let customerToken, product, prepared = false
  let priceListId, promotionId, campaignId
  let finalCode = code
  const modal = () => page.locator('[role="dialog"]:visible').last()
  const control = (name, scope = page) => scope.getByRole("button", { name, exact: typeof name === "string" })
    .or(scope.getByRole("link", { name, exact: typeof name === "string" })).first()
  const click = async (name, scope = page) => control(name, scope).click()
  const go = async path => {
    await page.goto(`${ui}${path}`)
    await page.locator("main").waitFor({ state: "visible" })
    assert.equal(new URL(page.url()).pathname.includes("/b2b/"), false, "B2C destination must stay in the native commerce space")
  }
  const reload = async () => { await page.reload(); await page.locator("main").waitFor() }
  const mutation = async (action, path) => {
    const [response] = await Promise.all([
      page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === path),
      action(),
    ])
    assert.ok(response.ok(), `Real UI POST ${path}: ${response.status()} ${await response.text()}`)
    return response.json()
  }
  const noCompanyControls = async (scope = modal()) => {
    assert.equal(await scope.getByRole("combobox", { name: /^(Companies|Company groups)$/i }).count(), 0)
    assert.equal(await scope.getByText(/^(Company availability|Company audience|Companies|Company groups)$/i).count(), 0)
  }
  const action = async (suffix, name = "Edit") => {
    const triggers = page.locator('main button[aria-haspopup="menu"]')
    await triggers.first().waitFor({ state: "visible" })
    for (let index = 0, count = await triggers.count(); index < count; index++) {
      await triggers.nth(index).click()
      await page.getByRole("menu").last().waitFor({ state: "visible" })
      const items = page.getByRole("menuitem", { name, exact: typeof name === "string" })
      for (let itemIndex = 0, itemCount = await items.count(); itemIndex < itemCount; itemIndex++) {
        const item = items.nth(itemIndex)
        const href = await item.getAttribute("href")
        if (href && new URL(href, ui).pathname.endsWith(suffix)) {
          await item.click()
          return
        }
      }
      await page.keyboard.press("Escape")
    }
    assert.fail(`Native action ${name} to ${suffix} was not offered`)
  }
  const choose = async ({ name, label, scope = modal() }, value) => {
    await scope.waitFor({ state: "visible" })
    let input = name ? scope.locator(`[role="combobox"][name="${name}"]`) : scope.getByRole("combobox", { name: label, exact: true })
    if (!await input.count()) input = scope.getByRole("combobox", { name: label, exact: true })
    // Native multi-value Combobox keeps its hint in the input placeholder.
    if (!await input.count()) input = scope.getByPlaceholder(new RegExp(`^${label}$`, "i"))
    // These native rule values are already loaded options. Opening the static
    // combobox hides its input/placeholder; select the visible option directly.
    await input.first().click()
    await page.getByRole("option", { name: value, exact: typeof value === "string" }).first().click()
  }
  const finishValuesSelection = async heading => {
    // Native 2.23.1 can route Escape from an open multi-select to the dirty
    // form's leave prompt (R13 PERSONAL-02). Exercise the pointer workflow;
    // this does not assert that native Escape works or dismiss any leave prompt.
    await modal().getByRole("heading", { name: heading, exact: true }).click()
    await page.getByRole("option", { name: groupName, exact: true }).waitFor({ state: "hidden" })
    assert.equal(await page.getByRole("alertdialog", { name: "Are you sure you want to leave this form?", exact: true }).count(), 0, "Finishing selection must keep the actual form open without a leave prompt")
  }
  const http = async (path, method = "GET", body, token) => {
    // These setup/verification requests do not inherit the merchant's cookies.
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json", "x-publishable-api-key": fixture.publishable_key, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    assert.ok(response.ok, `${method} ${path}: ${response.status} ${text}`)
    return JSON.parse(text)
  }
  const prepare = async () => {
    if (prepared) return
    const mode = (await admin("/admin/b2b/settings/commerce")).commerce.mode
    assert.equal(mode, "mixed", "The B2C regression requires a mixed-mode synthetic consumer")
    const password = `Synthetic-personal-${tag}!`
    const identity = await http("/auth/customer/emailpass/register", "POST", { email, password })
    const created = await http("/store/customers", "POST", { email, first_name: "Personal", last_name: tag }, identity.token)
    resources.customer_id = created.customer.id
    customerToken = (await http("/auth/customer/emailpass", "POST", { email, password })).token
    assert.ok(customerToken)
    const group = (await admin("/admin/customer-groups", "POST", { name: groupName })).customer_group
    resources.customer_group_id = group.id
    await admin(`/admin/customer-groups/${group.id}/customers`, "POST", { add: [resources.customer_id] })
    const personal = (await admin(`/admin/customers/${resources.customer_id}`)).customer
    assert.equal(personal.email, email, "New actor is accessible through native personal Customers")
    product = (await admin(`/admin/products/${fixture.product_id}`)).product
    assert.ok(product.variants.some(variant => variant.id === fixture.variant_id))
    preconditions.push({ source: "Native customer registration and Customer Group membership API setup, not an offer creation", customer_id: resources.customer_id, customer_group_id: group.id })
    prepared = true
  }
  const selectRow = async (name, scope = modal()) => {
    const row = scope.getByRole("row").filter({ hasText: name }).first()
    await row.waitFor()
    await row.getByRole("checkbox").first().check()
  }
  const setPriceCell = async amount => {
    const field = `products.${fixture.product_id}.variants.${fixture.variant_id}.currency_prices.eur.0.amount`
    const input = modal().locator(`input[name="${field}"]`)
    await input.waitFor({ state: "visible" })
    // Enter the native spreadsheet cell through its real overlay before typing.
    await input.locator('xpath=ancestor::*[@role="gridcell"][1]').dblclick()
    await input.fill(String(amount))
    await input.press("Tab")
  }
  const priceRules = priceList => priceList.rules?.["customer.groups.id"] ?? []
  const assertPersonalRules = rules => assert.ok(!rules.some(rule => /^(company\.|company_id|company_group_id)/.test(rule.attribute)), "Native customer targeting must not become Company targeting")
  const newCart = async token => {
    let cart = (await http("/store/carts", "POST", {
      region_id: fixture.region_id, sales_channel_id: fixture.sales_channel_id,
      email: token ? email : `guest-${tag}@example.test`,
      shipping_address: { first_name: "Personal", last_name: "Fixture", address_1: "1 Native Street", city: "Paris", postal_code: "75001", country_code: "fr", phone: "+33111223344" },
    }, token)).cart
    resources.carts.push(cart.id)
    if (token) cart = (await http(`/store/carts/${cart.id}/customer`, "POST", {}, token)).cart
    cart = (await http(`/store/carts/${cart.id}/line-items`, "POST", { variant_id: fixture.variant_id, quantity: 1 }, token)).cart
    return cart
  }

  await check("PERSONAL-01", async () => {
    await prepare()
    await go("/price-lists")
    await click("Create")
    await noCompanyControls()
    await modal().locator('input[name="title"]').fill(title)
    await modal().locator('textarea[name="description"]').fill(`Native personal pricing ${tag}`)
    await click("Browse", modal())
    await selectRow(groupName)
    await click("Save", modal())
    await modal().getByText(groupName, { exact: true }).waitFor()
    await click("Continue", modal())
    await selectRow(product.title)
    await click("Continue", modal())
    await setPriceCell(75)
    const created = await mutation(() => click("Save", modal()), "/admin/price-lists")
    priceListId = created.price_list.id
    resources.price_list_id = priceListId
    await page.waitForURL(url => url.pathname === `/app/price-lists/${priceListId}`)
    await reload()
    await noCompanyControls(page.locator("main"))
    let priceList = (await admin(`/admin/price-lists/${priceListId}`)).price_list
    assert.equal(priceList.title, title)
    assert.ok(priceRules(priceList).includes(resources.customer_group_id))
    assert.ok(!Object.keys(priceList.rules ?? {}).some(key => /^(company\.|company_id|company_group_id)/.test(key)))
    let prices = (await admin(`/admin/price-lists/${priceListId}/prices`)).prices
    assert.ok(prices.some(price => Number(price.amount) === 75 && price.currency_code === "eur"))
    await action(`/${priceListId}/edit`)
    await noCompanyControls()
    await modal().locator('input[name="title"]').fill(`${title} edited`)
    await mutation(() => click("Save", modal()), `/admin/price-lists/${priceListId}`)
    await page.waitForURL(url => url.pathname === `/app/price-lists/${priceListId}`)
    await action(`/${priceListId}/configuration`)
    await noCompanyControls()
    await modal().getByText(groupName, { exact: true }).waitFor()
    await mutation(() => click("Save", modal()), `/admin/price-lists/${priceListId}`)
    await page.waitForURL(url => url.pathname === `/app/price-lists/${priceListId}`)
    await action(`/${priceListId}/products/edit`, /Edit prices|Edit/)
    await setPriceCell(77)
    await mutation(() => click("Save", modal()), `/admin/price-lists/${priceListId}/prices/batch`)
    await page.waitForURL(url => url.pathname === `/app/price-lists/${priceListId}`)
    await reload()
    priceList = (await admin(`/admin/price-lists/${priceListId}`)).price_list
    assert.equal(priceList.title, `${title} edited`)
    assert.ok(priceRules(priceList).includes(resources.customer_group_id))
    prices = (await admin(`/admin/price-lists/${priceListId}/prices`)).prices
    assert.ok(prices.some(price => Number(price.amount) === 77 && price.currency_code === "eur"))
    const personalCart = await newCart(customerToken)
    const guestCart = await newCart()
    assert.equal(Number(personalCart.items[0].unit_price), 77, "New native group member receives the price saved through UI")
    assert.equal(Number(guestCart.items[0].unit_price), 100, "An ungrouped personal shopper keeps the seeded base price")
    assert.ok(!(await admin("/admin/b2b/price-lists?limit=100")).price_lists.some(row => row.id === priceListId))
    return { price_list_id: priceListId, customer_group_id: resources.customer_group_id, actual_personal_price: 77, actual_ungrouped_price: 100, boundary: "Offer created and edited through native UI; real Store API verifies pricing" }
  })

  await check("PERSONAL-02", async () => {
    await prepare()
    await go("/promotions")
    await click("Create")
    await modal().getByRole("radio", { name: /^Percentage off order/ }).click()
    await click("Continue", modal())
    await noCompanyControls()
    await modal().getByRole("radio", { name: /^Active/ }).click()
    await modal().locator('input[name="code"]').fill(code)
    await modal().locator('input[name="application_method.value"]').fill("10")
    const eligibility = modal().getByRole("heading", { name: "Who can use this code?", exact: true }).locator("xpath=..")
    await click("Add condition", eligibility)
    await modal().getByRole("combobox").filter({ hasText: /^Select Attribute$/i }).first().click()
    assert.equal(await page.getByRole("option", { name: /^(Company|Companies|Company groups?)$/i }).count(), 0)
    await page.getByRole("option", { name: "Customer Group", exact: true }).click()
    await modal().getByRole("combobox").filter({ hasText: /^Select Operator$/i }).first().click()
    await page.getByRole("option", { name: "In", exact: true }).click()
    await choose({ name: "rules.0.values", label: "Select values" }, groupName)
    await finishValuesSelection("Who can use this code?")
    await noCompanyControls()
    await click("Continue", modal())
    await noCompanyControls()
    const created = await mutation(() => click("Save", modal()), "/admin/promotions")
    promotionId = created.promotion.id
    resources.promotion_id = promotionId
    await page.waitForURL(url => url.pathname === `/app/promotions/${promotionId}`)
    await reload()
    await noCompanyControls(page.locator("main"))
    let promotion = (await admin(`/admin/promotions/${promotionId}`)).promotion
    let rule = promotion.rules.find(rule => rule.attribute === "customer.groups.id")
    assert.ok(rule?.values.some(value => value.value === resources.customer_group_id))
    assertPersonalRules(promotion.rules)
    await action(`/${promotionId}/edit`)
    await noCompanyControls()
    finalCode = `${code}-EDITED`
    await modal().locator('input[name="code"]').fill(finalCode)
    await modal().locator('input[name="value"]').fill("15")
    await mutation(() => click("Save", modal()), `/admin/promotions/${promotionId}`)
    await page.waitForURL(url => url.pathname === `/app/promotions/${promotionId}`)
    await action(`/${promotionId}/rules/edit`, /Edit|Manage/)
    await noCompanyControls()
    // The native compact multi-value picker shows a count badge on reopen.
    // Open its real popup and inspect the saved option without toggling it.
    const valuesPicker = modal().locator('input[role="combobox"]')
    await valuesPicker.first().waitFor({ state: "visible" })
    assert.equal(await valuesPicker.count(), 1, "This usage-condition form must have one Customer Group values picker")
    await valuesPicker.click()
    if (await valuesPicker.getAttribute("aria-expanded") === "false") await valuesPicker.press("ArrowDown")
    const selectedGroup = page.getByRole("option", { name: groupName, exact: true })
    await selectedGroup.waitFor({ state: "visible" })
    assert.equal(await selectedGroup.getAttribute("aria-selected"), "true", "Reopened native picker must keep the actual Customer Group selected")
    await finishValuesSelection("Edit usage conditions")
    await click("Cancel", modal())
    // Opening the native values picker can mark the form dirty even without
    // changing selection. Follow its real discard prompt if it is offered.
    const discard = page.getByRole("alertdialog", { name: "Are you sure you want to leave this form?", exact: true })
    await Promise.race([
      page.waitForURL(url => url.pathname === `/app/promotions/${promotionId}`),
      discard.waitFor({ state: "visible" }),
    ])
    if (await discard.isVisible()) {
      await discard.getByText("You have unsaved changes that will be lost if you exit this form.", { exact: true }).waitFor()
      await discard.getByRole("button", { name: "Continue", exact: true }).click()
    }
    await page.waitForURL(url => url.pathname === `/app/promotions/${promotionId}`)
    await reload()
    promotion = (await admin(`/admin/promotions/${promotionId}`)).promotion
    rule = promotion.rules.find(rule => rule.attribute === "customer.groups.id")
    assert.ok(rule?.values.some(value => value.value === resources.customer_group_id))
    assert.equal(Number(promotion.application_method.value), 15)
    assert.equal(promotion.code, finalCode)
    assertPersonalRules(promotion.rules)
    const cart = await newCart(customerToken)
    const applied = (await http(`/store/carts/${cart.id}/promotions`, "POST", { promo_codes: [finalCode] }, customerToken)).cart
    assert.ok(Number(applied.discount_total) > 0)
    assert.ok(applied.items.flatMap(item => item.adjustments ?? []).some(adjustment => adjustment.code === finalCode))
    const guest = await newCart()
    const refused = (await http(`/store/carts/${guest.id}/promotions`, "POST", { promo_codes: [finalCode] })).cart
    assert.ok(!refused.items.flatMap(item => item.adjustments ?? []).some(adjustment => adjustment.code === finalCode), "Customer Group condition excludes an ungrouped shopper")
    assert.ok(!(await admin("/admin/b2b/promotions?limit=100")).promotions.some(row => row.id === promotionId))
    return { promotion_id: promotionId, customer_group_id: resources.customer_group_id, actual_group_discount: Number(applied.discount_total), ungrouped_code_applied: false, boundary: "Promotion created and edited through UI; actual native Customer Group eligibility verified on real carts" }
  })

  await check("PERSONAL-03", async () => {
    await prepare()
    assert.ok(promotionId, "PERSONAL-02 must create a native promotion for campaign association")
    await go("/campaigns")
    await click("Create")
    await noCompanyControls()
    await modal().locator('input[name="name"]').fill(campaignName)
    await modal().locator('input[name="campaign_identifier"]').fill(`personal-${tag}`)
    await modal().locator('textarea[name="description"]').fill(`Native B2C campaign ${tag}`)
    await modal().getByRole("radio", { name: /^Usage/ }).click()
    await modal().locator('input[name="budget.limit"]').fill("20")
    const created = await mutation(() => click("Create", modal()), "/admin/campaigns")
    campaignId = created.campaign.id
    resources.campaign_id = campaignId
    await page.waitForURL(url => url.pathname === `/app/campaigns/${campaignId}`)
    await reload()
    await noCompanyControls(page.locator("main"))
    let campaign = (await admin(`/admin/campaigns/${campaignId}`)).campaign
    assert.equal(campaign.budget.type, "usage")
    assert.equal(Number(campaign.budget.limit), 20)
    await action(`/${campaignId}/edit`)
    await noCompanyControls()
    await modal().locator('input[name="name"]').fill(`${campaignName} edited`)
    await mutation(() => click("Save", modal()), `/admin/campaigns/${campaignId}`)
    await page.waitForURL(url => url.pathname === `/app/campaigns/${campaignId}`)
    await action(`/${campaignId}/edit-budget`)
    await noCompanyControls()
    await modal().locator('input[name="limit"]').fill("30")
    await mutation(() => click("Save", modal()), `/admin/campaigns/${campaignId}`)
    await page.waitForURL(url => url.pathname === `/app/campaigns/${campaignId}`)
    await page.locator(`main a[href$="/campaigns/${campaignId}/add-promotions"]`).click()
    await noCompanyControls()
    await selectRow(finalCode)
    await mutation(() => click("Save", modal()), `/admin/campaigns/${campaignId}/promotions`)
    await page.waitForURL(url => url.pathname === `/app/campaigns/${campaignId}`)
    await reload()
    campaign = (await admin(`/admin/campaigns/${campaignId}?fields=${encodeURIComponent("+promotions.*")}`)).campaign
    assert.equal(campaign.name, `${campaignName} edited`)
    assert.equal(Number(campaign.budget.limit), 30)
    assert.ok(campaign.promotions.some(promotion => promotion.id === promotionId))
    const promotion = (await admin(`/admin/promotions/${promotionId}`)).promotion
    assert.equal(promotion.campaign_id ?? promotion.campaign?.id, campaignId)
    assert.ok(promotion.rules.find(rule => rule.attribute === "customer.groups.id")?.values.some(value => value.value === resources.customer_group_id))
    await page.getByRole("row").filter({ hasText: finalCode }).first().click()
    await page.waitForURL(url => url.pathname === `/app/promotions/${promotionId}`)
    await action(`/${campaignId}`, /Go to campaign/i)
    await page.waitForURL(url => url.pathname === `/app/campaigns/${campaignId}`)
    await reload()
    await page.getByRole("heading", { name: `${campaignName} edited`, exact: true }).waitFor()
    assert.equal(new URL(page.url()).pathname.includes("/b2b/"), false)
    assert.ok(!(await admin("/admin/b2b/campaigns?limit=100")).campaigns.some(row => row.id === campaignId))
    return { campaign_id: campaignId, promotion_id: promotionId, persisted_budget_type: "usage", persisted_budget_limit: 30, native_round_trip: true }
  })
  return { resources, preconditions, boundary: "Only offer creation/edit/reopen/association actions count as UI; native customer/group setup and cart calculations use real APIs" }
}
