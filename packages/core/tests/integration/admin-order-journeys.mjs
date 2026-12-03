import { createHash } from "node:crypto"
import { csv2json } from "json-2-csv"

// Run only against the shared runner's isolated synthetic consumer. API writes
// below prepare independent authorized/paid/fulfilled orders for advanced UI
// actions; they are recorded as preconditions, never counted as UI coverage.
export async function runOrderJourneys({ page, base, admin, fixture, check, runId, flavor, assert }) {
  const ui = `${base.replace(/\/$/, "")}/app`
  const notes = []
  const preconditions = []
  const resources = { drafts: [], orders: [] }
  const tag = `${runId}-${flavor}`.replace(/[^a-zA-Z0-9-]/g, "")
  const email = `orders-${tag}@example.test`
  const literal = value => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  const companyId = fixture.company_ids.A
  const modal = () => page.locator('[role="dialog"]:visible').last()
  const control = (name, scope = page) => scope.getByRole("button", { name, exact: typeof name === "string" })
    .or(scope.getByRole("link", { name, exact: typeof name === "string" })).first()
  const click = async (name, scope = page) => control(name, scope).click()
  const go = async path => {
    await page.goto(`${ui}${path}`)
    await page.locator("main").waitFor({ state: "visible" })
  }
  const mutation = async (action, path, method = "POST", matchesRequest = () => true) => {
    const [response] = await Promise.all([
      page.waitForResponse(response => response.request().method() === method &&
        (typeof path === "string" ? new URL(response.url()).pathname === path : path.test(new URL(response.url()).pathname)) &&
        matchesRequest(response.request())),
      action(),
    ])
    assert.ok(response.ok(), `${method} ${new URL(response.url()).pathname}: ${response.status()} ${await response.text()}`)
    return response
  }
  const choose = async ({ label, name, scope = modal(), search = true }, value) => {
    await scope.waitFor({ state: "visible" })
    let input = name ? scope.locator(`[role="combobox"][name="${name}"]`) : scope.getByRole("combobox", { name: label, exact: true })
    if (!await input.count()) input = scope.getByRole("combobox", { name: label, exact: true })
    // Native allocation Select.Root does not label its sole DOM trigger.
    if (!await input.count() && await scope.getByRole("combobox").count() === 1) input = scope.getByRole("combobox")
    if (!await input.count()) {
      // Native RMA labels can sit outside Form.Item without labelling its input.
      // Select only the combobox in that label's nearest field layout row.
      const fieldLabel = scope.locator("label").filter({ hasText: new RegExp(`^${label}(?:\\s|$)`, "i") }).first()
      await fieldLabel.waitFor({ state: "visible" })
      input = fieldLabel.locator('xpath=ancestor::div[.//*[@role="combobox"]][1]').getByRole("combobox")
      assert.equal(await input.count(), 1, `Exactly one native combobox must belong to ${label}`)
    }
    // Radix Select legitimately hides its containing dialog while the popup
    // is open. Retain the actual visible trigger before clicking: re-running
    // getByRole afterwards would exclude it from the accessibility tree.
    const trigger = required(await input.first().elementHandle(), `${label} combobox trigger`)
    const editableInput = await trigger.evaluate(el => el.tagName === "INPUT" && !el.readOnly)
    // Keep the previously working searchable-input click/fill gesture. The
    // disclosure shortcut regressed Buyer selection in R12; static Ariakit
    // controls remain under a separate event probe before changing their flow.
    await trigger.click()
    if (await trigger.getAttribute("aria-expanded") === "false") await trigger.press("ArrowDown")
    if (search && typeof value === "string" && editableInput) await trigger.fill(value)
    const option = page.getByRole("option", { name: value, exact: typeof value === "string" }).first()
    await option.waitFor({ state: "visible" })
    await option.click()
  }
  // Native action triggers have no accessible name; inspect actual menu items
  // instead of assuming trigger order. Opening an item always uses the UI.
  const action = async (name, { section, optional = false, scope = page.locator("main"), waitForCloseFocus = false } = {}) => {
    await scope.waitFor({ state: "visible" })
    if (section) scope = scope.getByRole("heading", { name: section, exact: true }).locator("xpath=..")
    await scope.waitFor({ state: "visible" })
    const direct = scope.getByRole("link", { name, exact: typeof name === "string" })
    if (await direct.count() && await direct.first().isVisible()) {
      const href = await direct.first().getAttribute("href")
      await direct.first().click()
      return { href }
    }
    const triggers = scope.locator('button[aria-haspopup="menu"]')
    await triggers.first().waitFor({ state: "visible" })
    const count = await triggers.count()
    for (let index = 0; index < count; index++) {
      await triggers.nth(index).click()
      await page.getByRole("menu").last().waitFor({ state: "visible" })
      const item = page.getByRole("menuitem", { name, exact: typeof name === "string" })
      if (await item.count() && await item.first().isVisible()) {
        const href = await item.first().getAttribute("href")
        assert.notEqual(await item.first().getAttribute("aria-disabled"), "true", `Disabled UI action: ${name}`)
        const nativeMenu = waitForCloseFocus
          ? required(await page.getByRole("menu").last().elementHandle(), "native action menu") : null
        const nativeTrigger = waitForCloseFocus
          ? required(await triggers.nth(index).elementHandle(), "native action menu trigger") : null
        await item.first().click()
        if (waitForCloseFocus) {
          // Add Reason inserts a new field while this menu exits. Wait for its
          // native focus restoration before opening that field's popup.
          await nativeMenu.waitForElementState("hidden")
          await page.waitForFunction(element => document.activeElement === element, nativeTrigger)
        }
        return { href }
      }
      await page.keyboard.press("Escape")
    }
    if (optional) return null
    assert.fail(`Visible native action not found: ${String(name)}${section ? ` in ${section}` : ""}`)
  }
  const confirm = async () => {
    const prompt = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: /Are you sure|Capture payment|Confirm/i })).last()
    await prompt.waitFor({ state: "visible" })
    await click(/^(Continue|Confirm|Delete|Yes, confirm)$/, prompt)
  }
  const required = (value, label) => { assert.ok(value, `Prerequisite UI journey failed: ${label}`); return value }
  const orderFields = "id,status,is_draft_order,display_id,email,currency_code,total,discount_total,shipping_total,canceled_at,*items,*items.variant,*items.variant.inventory_items.inventory,*shipping_address,*billing_address,*fulfillments,*fulfillments.items,*fulfillments.labels,*payment_collections,*payment_collections.payments,*payment_collections.payments.refunds,*shipping_methods,+summary,+metadata"
  const readOrder = async id => (await admin(`/admin/b2b/orders/${id}?fields=${encodeURIComponent(orderFields)}`)).order
  const readDraft = async id => (await admin(`/admin/b2b/draft-orders/${id}`)).draft_order
  const reload = async () => {
    await page.reload()
    await page.locator("main").waitFor()
    if (/\/b2b\/(draft-orders|orders)\/[^/]+$/.test(new URL(page.url()).pathname)) {
      await page.getByRole("heading", { name: /^(Draft Order #|#\d)/ }).first().waitFor()
      await page.getByRole("heading", { name: "Customer", exact: true }).waitFor()
    }
  }
  const detail = async (kind, id) => {
    await go(`/b2b/${kind}/${required(id, kind)}`)
    await page.getByRole("heading", { name: kind === "orders" ? /^#\d+/ : /^Draft Order #/ }).first().waitFor()
  }
  let company, addresses, region, channel, location, shipping, product
  const loadPrerequisites = async () => {
    if (company) return
    company = (await admin(`/admin/b2b/companies/${companyId}`)).company
    addresses = (await admin(`/admin/b2b/companies/${companyId}/addresses`)).addresses
    region = (await admin(`/admin/regions/${fixture.region_id}`)).region
    channel = (await admin(`/admin/sales-channels/${fixture.sales_channel_id}`)).sales_channel
    const locations = (await admin("/admin/stock-locations?limit=100")).stock_locations
    shipping = (await admin(`/admin/shipping-options/${fixture.shipping_option_id}?fields=${encodeURIComponent("+service_zone.fulfillment_set.location.*")}`)).shipping_option
    const shippingLocation = shipping.service_zone?.fulfillment_set?.location?.id
    location = locations.find(row => row.id === shippingLocation) ?? locations[0]
    product = (await admin(`/admin/products/${fixture.product_id}`)).product
    assert.ok(addresses?.length && location && region && channel && product)
  }
  const createDraftUI = async ({ owner = companyId, addressId, contact = email } = {}) => {
    await loadPrerequisites()
    const ownerCompany = owner === companyId ? company : (await admin(`/admin/b2b/companies/${owner}`)).company
    const ownerAddresses = owner === companyId ? addresses : (await admin(`/admin/b2b/companies/${owner}/addresses`)).addresses
    const address = ownerAddresses.find(row => row.id === addressId) ?? ownerAddresses[0]
    assert.ok(address, "Company-owned shipping address required")
    await go("/b2b/draft-orders")
    await click("Create")
    await choose({ label: "Company", name: "company_id" }, ownerCompany.name)
    if (owner === companyId && fixture.customer_ids?.alice) {
      const buyer = (await admin(`/admin/b2b/buyers/${fixture.customer_ids.alice}`)).customer
      await choose({ label: "Buyer", name: "customer_id" }, literal(buyer.email))
    }
    await modal().locator('input[name="email"]').fill(contact)
    await choose({ label: "Company address", name: "shipping_address_id" }, literal(address.address_1))
    await choose({ label: "Region", name: "region_id" }, region.name)
    await choose({ label: "Sales Channel", name: "sales_channel_id" }, channel.name)
    const response = await mutation(() => click("Save", modal()), "/admin/b2b/draft-orders")
    const draft = (await response.json()).draft_order
    resources.drafts.push(draft.id)
    await page.waitForURL(url => url.pathname === `/app/b2b/draft-orders/${draft.id}`)
    await reload()
    const persisted = await readDraft(draft.id)
    assert.equal(persisted.email, contact)
    assert.equal(persisted.shipping_address.address_1, address.address_1)
    assert.equal(persisted.company?.id ?? persisted.b2b_context?.company_id, owner)
    return persisted
  }
  const saveDraftEdit = async id => {
    await mutation(() => click("Save", modal()), new RegExp(`/admin/b2b/draft-orders/${id}/edit/confirm$`))
    await page.waitForURL(url => url.pathname === `/app/b2b/draft-orders/${id}`)
    await reload()
    return readDraft(id)
  }
  const editDraftItems = async id => { await detail("draft-orders", id); await action("Edit items", { section: "Summary" }) }
  const addItemMenu = async label => {
    await modal().locator('button[aria-haspopup="menu"]').last().click()
    await page.getByRole("menuitem", { name: label, exact: true }).click()
  }
  const selectProductRow = async (saveLabel = "Save") => {
    const row = modal().getByRole("row").filter({ hasText: product.title }).first()
    await row.waitFor()
    await row.getByRole("checkbox").first().check()
    await click(saveLabel, modal())
  }
  const inputValue = async (locator, value) => {
    await locator.fill(String(value))
    await locator.press("Tab")
  }
  const writeMetadata = async (kind, id, key, value, networkFault = false) => {
    await detail(kind, id)
    await page.locator(`main a[href$="/${kind === "orders" ? "metadata/edit" : "metadata"}"]`).first().click()
    const keys = modal().locator('input[placeholder="Key"]')
    const values = modal().locator('input[placeholder="Value"]')
    let index = 0
    if (await keys.first().inputValue()) {
      const addRow = control("Add row", modal())
      if (await addRow.count()) await addRow.click()
      else {
        await keys.last().hover()
        const row = keys.last().locator('xpath=ancestor::div[.//button[@aria-haspopup="menu"]][1]')
        await row.locator('button[aria-haspopup="menu"]').click()
        await page.getByRole("menuitem", { name: "Insert row below", exact: true }).click()
      }
      index = await keys.count() - 1
    }
    await keys.nth(index).fill(key)
    await values.nth(index).fill(value)
    if (networkFault) {
      const target = `${base}/admin/b2b/${kind}/${id}`
      let aborted = false
      const handler = async route => {
        if (!aborted && route.request().method() === "POST" && route.request().postDataJSON()?.metadata?.[key] === value) {
          aborted = true
          await route.abort("failed")
        } else await route.continue()
      }
      await page.route(target, handler)
      try {
        const failed = page.waitForEvent("requestfailed", { predicate: request => request.url() === target && request.method() === "POST" })
        await click("Save", modal())
        await failed
        await page.waitForFunction(() => [...document.querySelectorAll('[role="dialog"] button')].some(button => button.textContent.trim() === "Save" && !button.disabled))
        assert.ok(aborted && await modal().isVisible(), "Transport failure must leave metadata editable")
        notes.push({ id: kind === "orders" ? "ORDER-04" : "DRAFT-10", boundary: "synthetic network abort before server; retry real request", expected_requestfailed: target })
      } finally {
        await page.unroute(target, handler)
      }
    }
    await mutation(() => click("Save", modal()), `/admin/b2b/${kind}/${id}`)
    await page.waitForURL(url => url.pathname === `/app/b2b/${kind}/${id}`)
    await reload()
    const persisted = kind === "orders" ? await readOrder(id) : await readDraft(id)
    assert.equal(persisted.metadata[key], value)
    return {
      resource_id: id, metadata_key: key,
      ...(networkFault ? {
        boundary: "synthetic network abort before server; retry real request",
        expected_requestfailed: `${base}/admin/b2b/${kind}/${id}`,
        retry_persisted_after_reload: true,
      } : {}),
    }
  }

  let draftId, completedOrderId, fulfillmentOrderId, shipmentId
  const customTitle = `Custom ${tag}`
  await check("DRAFT-01", async () => {
    const draft = await createDraftUI()
    draftId = draft.id
    assert.equal(draft.region_id, fixture.region_id)
    assert.equal(draft.sales_channel_id, fixture.sales_channel_id)
    if (fixture.customer_ids?.alice) assert.equal(draft.customer_id, fixture.customer_ids.alice)
    assert.ok(draft.billing_address?.address_1, "Company billing snapshot must be present")
  })
  await check("COMPANY-07", async () => {
    required(fixture.ui_company?.id, "BUY-created Company")
    required(fixture.ui_company.shipping_address_ids?.[0], "BUY-created shipping address")
    const draft = await createDraftUI({ owner: fixture.ui_company.id, addressId: fixture.ui_company.shipping_address_ids[0], contact: `address-${tag}@example.test` })
    const selected = (await admin(`/admin/b2b/companies/${fixture.ui_company.id}/addresses`)).addresses.find(row => row.id === fixture.ui_company.shipping_address_ids[0])
    assert.equal(draft.shipping_address.address_1, selected.address_1)
    assert.equal(draft.shipping_address.city, selected.city)
  })
  await check("DRAFT-02", async () => {
    await editDraftItems(draftId)
    await addItemMenu("Add items")
    await selectProductRow("Update items")
    const draft = await saveDraftEdit(draftId)
    const item = draft.items.find(row => row.variant_id === fixture.variant_id)
    assert.ok(item, "Actual catalogue selection must persist")
    assert.equal(Number(item.quantity), 1)
    assert.ok(Number(item.unit_price) > 0)
  })
  await check("DRAFT-03", async () => {
    await editDraftItems(draftId)
    await addItemMenu("Add custom item")
    await modal().locator('input[name="title"]').fill(customTitle)
    await modal().locator('input[name="unit_price"]').fill("12.50")
    await inputValue(modal().locator('input[name="quantity"]'), 2)
    await click("Add item", modal())
    const draft = await saveDraftEdit(draftId)
    const item = draft.items.find(row => row.title === customTitle && !row.variant_id)
    assert.ok(item)
    assert.equal(Number(item.quantity), 2)
    assert.equal(Number(item.unit_price), 12.5)
    assert.ok(Number.isFinite(Number(item.tax_total)), "Native taxes must be persisted/calculated")
  })
  await check("DRAFT-04", async () => {
    await editDraftItems(draftId)
    const row = modal().locator("form").filter({ hasText: product.title }).last()
    await row.getByRole("button").last().click()
    const quantity = row.locator('input[name="quantity"]')
    await quantity.fill("123")
    await quantity.press("Enter")
    // Native KeyboundForm intentionally ignores Enter without Ctrl/Meta.
    // Check that Enter and blur preserve the full value, then use its row save.
    assert.equal(await quantity.inputValue(), "123")
    await inputValue(row.locator('input[name="quantity"]'), 123)
    await row.locator('input[name="unit_price"]').fill("17.25")
    await row.getByRole("button").last().click()
    await row.locator('input[name="quantity"]').waitFor({ state: "hidden" })
    const draft = await saveDraftEdit(draftId)
    const item = draft.items.find(row => row.variant_id === fixture.variant_id)
    assert.equal(Number(item.quantity), 123)
    assert.equal(Number(item.unit_price), 17.25)
  })
  await check("DRAFT-05", async () => {
    const before = await readDraft(required(draftId, "DRAFT-01"))
    assert.ok(before.items.some(row => row.title === customTitle))
    await editDraftItems(draftId)
    const row = modal().locator("form").filter({ hasText: customTitle }).last()
    await row.getByRole("button").last().click()
    // Editing replaces the custom title text with an input, so the display
    // row's hasText locator no longer matches after the pencil click.
    const editingRow = modal().locator("form").filter({ has: page.locator('input[name="title"]') }).last()
    assert.equal(await editingRow.locator('input[name="title"]').inputValue(), customTitle)
    await editingRow.locator('input[name="quantity"]').fill("0")
    await editingRow.getByRole("button").last().click()
    await editingRow.locator('input[name="quantity"]').waitFor({ state: "hidden" })
    const draft = await saveDraftEdit(draftId)
    assert.ok(!draft.items.some(row => row.title === customTitle && Number(row.quantity) > 0))
    assert.ok(Number(draft.total) < Number(before.total))
  })
  await check("DRAFT-06", async () => {
    await detail("draft-orders", draftId)
    await action("Edit email", { section: "Customer" })
    const editedEmail = `edited-${tag}@example.test`
    await modal().locator('input[name="email"]').fill("invalid-email")
    await click("Save", modal())
    assert.ok(await modal().isVisible(), "Invalid email must not close the editor")
    await modal().locator('input[name="email"]').fill(editedEmail)
    await mutation(() => click("Save", modal()), `/admin/b2b/draft-orders/${draftId}`)
    await page.waitForURL(url => url.pathname === `/app/b2b/draft-orders/${draftId}`)
    await action("Edit shipping address", { section: "Customer" })
    await modal().locator('input[name="phone"]').fill("+33123456789")
    await mutation(() => click("Save", modal()), `/admin/b2b/draft-orders/${draftId}`)
    await page.waitForURL(url => url.pathname === `/app/b2b/draft-orders/${draftId}`)
    await reload()
    const draft = await readDraft(draftId)
    assert.equal(draft.email, editedEmail)
    assert.equal(draft.shipping_address.phone, "+33123456789")
  })
  await check("DRAFT-07", async () => {
    await loadPrerequisites()
    await detail("draft-orders", draftId)
    await action("Edit shipping address", { section: "Customer" })
    const address = addresses.at(-1)
    await choose({ label: "Company addresses" }, literal(address.address_1))
    await mutation(() => click("Save", modal()), `/admin/b2b/draft-orders/${draftId}`)
    await page.waitForURL(url => url.pathname === `/app/b2b/draft-orders/${draftId}`)
    await reload()
    const draft = await readDraft(draftId)
    assert.equal(draft.shipping_address.address_1, address.address_1)
    assert.ok(draft.billing_address.address_1, "Billing stays the trusted Company snapshot")
    const offered = await action("Edit billing address", { section: "Customer", optional: true })
    notes.push({ id: "DRAFT-07", billing_edit_offered: !!offered, href: offered?.href })
    if (offered) {
      // A visible native action must resolve even when billing is read-only.
      await page.getByRole("heading", { name: /Edit billing address/i }).waitFor()
      await page.locator('input[name="address_1"]').waitFor()
      await click("Cancel", modal())
    }
  })
  const addShippingUI = async id => {
    await detail("draft-orders", id)
    await click(/^(Add shipping|Edit shipping)$/)
    await click("Add shipping option", modal())
    await choose({ label: "Location", name: "location_id" }, location.name)
    await choose({ label: "Shipping option", name: "shipping_option_id" }, shipping.name)
    await click("Add", modal())
    return saveDraftEdit(id)
  }
  await check("DRAFT-08", async () => {
    await loadPrerequisites()
    let draft = await addShippingUI(draftId)
    assert.ok(draft.shipping_methods.some(row => row.shipping_option_id === fixture.shipping_option_id))
    assert.equal(Number(draft.shipping_total), 10)
    await click(/^(Edit shipping|Add shipping)$/)
    await action("Edit shipping option", { scope: modal() })
    await modal().locator('input[name="custom_amount"]').fill("11")
    await click("Update", modal())
    draft = await saveDraftEdit(draftId)
    assert.equal(Number(draft.shipping_total), 11)
    await click(/^(Edit shipping|Add shipping)$/)
    await action("Remove shipping option", { scope: modal() })
    draft = await saveDraftEdit(draftId)
    assert.equal(Number(draft.shipping_total), 0)
    draft = await addShippingUI(draftId)
    assert.equal(Number(draft.shipping_total), 10)
  })
  await check("DRAFT-09", async () => {
    const promotions = (await admin("/admin/b2b/promotions?limit=100")).promotions
    const promotion = promotions.find(row => row.status === "active" && !row.is_automatic && row.application_method?.target_type === "items")
    assert.ok(promotion, "Eligible active B2B promotion fixture required for UI picker")
    await detail("draft-orders", draftId)
    await action("Edit promotions", { section: "Summary" })
    // Diagnostic only: capture delivered Save click/submit events and route
    // paths, never payloads, query strings, headers or authentication material.
    const trace = []
    const tracePrefix = "__manta_draft09_event__:"
    const appendTrace = event => { if (trace.length < 80) trace.push(event) }
    const relevantPath = url => {
      const path = new URL(url).pathname
      return path.startsWith(`/admin/b2b/draft-orders/${draftId}/edit`) ||
        path === `/admin/b2b/orders/${draftId}/preview` || path === "/admin/b2b/promotions"
    }
    const onRequest = request => {
      if (relevantPath(request.url())) appendTrace({ event: "request", method: request.method(), path: new URL(request.url()).pathname })
    }
    const onResponse = response => {
      if (relevantPath(response.url())) appendTrace({ event: "response", method: response.request().method(), path: new URL(response.url()).pathname, status: response.status() })
    }
    const onConsole = message => {
      if (message.type() === "debug" && message.text().startsWith(tracePrefix)) {
        appendTrace(JSON.parse(message.text().slice(tracePrefix.length)))
      }
    }
    const traceDrawer = () => page.evaluate(prefix => {
      window.__mantaDraft09TraceCleanup?.()
      let count = 0
      const observe = event => {
        const target = event.target instanceof Element ? event.target : null
        const button = event.type === "click" ? target?.closest("button") : null
        const form = event.type === "submit" && target instanceof HTMLFormElement ? target : null
        const dialog = (button || form)?.closest('[role="dialog"]')
        if (!dialog || !dialog.getClientRects().length ||
          dialog.querySelector("h1")?.textContent?.trim() !== "Edit Promotions") return
        if (button && button.textContent?.trim() !== "Save") return
        if (++count > 20) return
        console.debug(prefix + JSON.stringify({ event: event.type, trusted: event.isTrusted,
          ...(button ? { button_type: button.type, disabled: button.disabled } : {}) }))
      }
      document.addEventListener("click", observe, true)
      document.addEventListener("submit", observe, true)
      window.__mantaDraft09TraceCleanup = () => {
        document.removeEventListener("click", observe, true)
        document.removeEventListener("submit", observe, true)
        delete window.__mantaDraft09TraceCleanup
      }
    }, tracePrefix)
    const promotionReady = async () => {
      await modal().getByRole("paragraph").filter({ hasText: literal(promotion.code) }).waitFor({ state: "visible" })
      const combo = modal().getByRole("combobox", { name: "Apply promotions", exact: true })
      // The locator wait observes the real popup state; no Escape,
      // fixed delay, repeated Save click or API write can bypass readiness.
      await combo.locator('xpath=self::*[@aria-expanded="false"]').waitFor({ state: "visible" })
      await modal().getByRole("button", { name: "Save", exact: true }).locator('xpath=self::*[not(@disabled) and not(@aria-disabled="true")]').waitFor({ state: "visible" })
    }
    page.on("request", onRequest)
    page.on("response", onResponse)
    page.on("console", onConsole)
    try {
      await traceDrawer()
      await mutation(() => choose({ label: "Apply promotions" }, promotion.code),
        `/admin/b2b/draft-orders/${draftId}/edit/promotions`, "POST",
        request => request.postDataJSON()?.promo_codes?.includes(promotion.code))
      await promotionReady()
      appendTrace({ event: "ready", phase: "add" })
      let draft = await saveDraftEdit(draftId)
      assert.ok(Number(draft.discount_total) > 0, "Selected B2B promotion must actually discount the draft")
      const discounted = Number(draft.total)
      await action("Edit promotions", { section: "Summary" })
      await traceDrawer()
      await promotionReady()
      await mutation(() => modal().getByRole("paragraph").filter({ hasText: literal(promotion.code) }).locator("xpath=../..").getByRole("button").last().click(),
        `/admin/b2b/draft-orders/${draftId}/edit/promotions`, "DELETE",
        request => request.postDataJSON()?.promo_codes?.includes(promotion.code))
      await modal().getByRole("paragraph").filter({ hasText: literal(promotion.code) }).waitFor({ state: "hidden" })
      await modal().getByRole("combobox", { name: "Apply promotions", exact: true }).locator('xpath=self::*[@aria-expanded="false"]').waitFor({ state: "visible" })
      await modal().getByRole("button", { name: "Save", exact: true }).locator('xpath=self::*[not(@disabled) and not(@aria-disabled="true")]').waitFor({ state: "visible" })
      appendTrace({ event: "ready", phase: "remove" })
      draft = await saveDraftEdit(draftId)
      assert.ok(Number(draft.total) > discounted)
      assert.ok(!draft.items.flatMap(row => row.adjustments ?? []).some(row => row.code === promotion.code))
      return { drawer_trace: trace }
    } catch (error) {
      error.stack = `${error.stack || error.message}\nDRAFT-09 bounded drawer trace: ${JSON.stringify(trace)}`
      throw error
    } finally {
      page.off("request", onRequest)
      page.off("response", onResponse)
      page.off("console", onConsole)
      await page.evaluate(() => window.__mantaDraft09TraceCleanup?.()).catch(() => {})
    }
  })
  await check("DRAFT-10", async () => writeMetadata("draft-orders", required(draftId, "DRAFT-01"), "ui_journey", tag, true))
  await check("DRAFT-11", async () => {
    await loadPrerequisites()
    const template = addresses[0]
    const address = (await admin(`/admin/b2b/companies/${companyId}/addresses`, "POST", {
      kind: "shipping", label: `No phone ${tag}`, first_name: "Synthetic", last_name: "Validation",
      address_1: `Phone validation ${tag}`, city: template.city,
      postal_code: template.postal_code, country_code: template.country_code, phone: null,
    })).address
    preconditions.push({ source: "Company-owned address without phone for conversion validation", company_id: companyId, address_id: address.id })
    // A previous draft can retain its explicit phone override when addresses
    // change. Start this negative case from a new UI draft with no override.
    const conversionDraft = await createDraftUI({ addressId: address.id, contact: `convert-${tag}@example.test` })
    const conversionDraftId = conversionDraft.id
    assert.ok(!conversionDraft.shipping_address.phone)
    await editDraftItems(conversionDraftId)
    await addItemMenu("Add items")
    await selectProductRow("Update items")
    await saveDraftEdit(conversionDraftId)
    const [rejected] = await Promise.all([
      page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === `/admin/b2b/draft-orders/${conversionDraftId}/convert-to-order`),
      (async () => { await click("Convert to order"); await confirm() })(),
    ])
    assert.equal(rejected.status(), 400)
    assert.match(await rejected.text(), /delivery phone|required/i)
    await page.getByText(/delivery phone is required/i).first().waitFor()
    assert.equal((await readDraft(conversionDraftId)).id, conversionDraftId, "Draft-only endpoint must remain readable after refused conversion")
    notes.push({ id: "DRAFT-11", expected_http_error: { path: `/admin/b2b/draft-orders/${conversionDraftId}/convert-to-order`, status: 400 }, observation: "Missing phone rejected by real server, draft preserved; corrected in UI and retried" })
    await action("Edit shipping address", { section: "Customer" })
    await modal().locator('input[name="phone"]').fill("+33123456789")
    await mutation(() => click("Save", modal()), `/admin/b2b/draft-orders/${conversionDraftId}`)
    await page.waitForURL(url => url.pathname === `/app/b2b/draft-orders/${conversionDraftId}`)
    const converting = mutation(async () => { await click("Convert to order"); await confirm() }, `/admin/b2b/draft-orders/${conversionDraftId}/convert-to-order`)
    await converting
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${conversionDraftId}`)
    await reload()
    const order = await readOrder(conversionDraftId)
    assert.equal(order.id, conversionDraftId)
    assert.equal(order.is_draft_order, false)
    assert.equal(order.b2b_context?.company_id ?? order.company?.id, companyId)
    completedOrderId = order.id
    resources.orders.push(order.id)
    const matches = (await admin(`/admin/b2b/orders?display_id=${order.display_id}`)).orders.filter(row => row.id === order.id)
    assert.equal(matches.length, 1, "Finalization creates exactly one attributed order")
    return { order_id: order.id, expected_http_errors: [{ path: `/admin/b2b/draft-orders/${conversionDraftId}/convert-to-order`, status: 400 }], validation: "Missing phone refused, corrected through UI, one order after real retry" }
  })
  await check("DRAFT-12", async () => {
    const disposable = await createDraftUI({ contact: `delete-${tag}@example.test` })
    let confirmationOffered = false
    await mutation(async () => {
      await action("Delete draft order")
      const prompt = page.getByRole("alertdialog")
      if (await prompt.count() && await prompt.last().isVisible()) {
        confirmationOffered = true
        await confirm()
      }
    }, `/admin/b2b/draft-orders/${disposable.id}`, "DELETE")
    notes.push({ id: "DRAFT-12", confirmation_offered: confirmationOffered, boundary: "Actual native deletion action; no new confirmation imposed" })
    await page.waitForURL(url => url.pathname === "/app/b2b/draft-orders")
    const listed = (await admin("/admin/b2b/draft-orders?limit=100")).draft_orders
    assert.ok(!listed.some(row => row.id === disposable.id))
    if (completedOrderId) assert.equal((await readOrder(completedOrderId)).id, completedOrderId)
    else assert.equal((await readDraft(required(draftId, "DRAFT-01 preserved draft"))).id, draftId)
  })

  const store = async (path, method = "GET", body, token = fixture.customer_tokens.alice) => {
    // A separate bearer request must not inherit the merchant browser's cookies.
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "x-publishable-api-key": fixture.publishable_key, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    assert.ok(response.ok, `Fixture ${method} ${path}: ${response.status} ${text}`)
    return JSON.parse(text)
  }
  const paymentOf = order => order.payment_collections?.flatMap(row => row.payments ?? [])[0]
  const prepareOrder = async ({ paid = false, fulfilled = false, shipped = false, delivered = false, company: owner = companyId, contact = `fixture-${tag}@example.test` } = {}) => {
    await loadPrerequisites()
    assert.ok([companyId, fixture.company_ids.B].includes(owner), "Only the two synthetic Companies may prepare orders")
    const token = required(fixture.customer_tokens?.alice, "Alice is the seeded buyer of both synthetic Companies; Bob remains an outsider")
    const prefix = `/store/b2b/companies/${owner}/carts`
    let cart = (await store(prefix, "POST", {
      region_id: fixture.region_id, sales_channel_id: fixture.sales_channel_id,
      email: contact, shipping_address: { phone: "+33111223344" },
    }, token)).cart
    await store(`${prefix}/${cart.id}/line-items`, "POST", { variant_id: fixture.variant_id, quantity: 3 }, token)
    await store(`${prefix}/${cart.id}/shipping-methods`, "POST", { option_id: fixture.shipping_option_id }, token)
    await store(`${prefix}/${cart.id}/payment-sessions`, "POST", { provider_id: fixture.payment_provider_id ?? "pp_system_default" }, token)
    let order = (await store(`${prefix}/${cart.id}/complete`, "POST", {}, token)).order
    order = await readOrder(order.id)
    resources.orders.push(order.id)
    const preparation = { order_id: order.id, cart_id: cart.id, source: "Real Company checkout API prerequisite", company_id: owner, contact, paid, fulfilled, shipped, delivered }
    preconditions.push(preparation)
    if (paid) {
      const payment = required(paymentOf(order), "test provider authorization")
      if (!payment.captured_at) await admin(`/admin/b2b/payments/${payment.id}/capture`, "POST", { amount: Number(payment.amount) })
    }
    if (fulfilled) {
      await admin(`/admin/b2b/orders/${order.id}/fulfillments`, "POST", {
        location_id: location.id, shipping_option_id: fixture.shipping_option_id,
        items: [{ id: order.items[0].id, quantity: 3 }], no_notification: true,
      })
    }
    order = await readOrder(order.id)
    if (shipped) {
      const fulfillment = required(order.fulfillments?.find(row => !row.canceled_at), "prepared fulfillment")
      await admin(`/admin/b2b/orders/${order.id}/fulfillments/${fulfillment.id}/shipments`, "POST", {
        items: fulfillment.items.filter(row => row.line_item_id).map(row => ({ id: row.line_item_id, quantity: row.quantity })),
        labels: [], no_notification: true,
      })
      order = await readOrder(order.id)
    }
    if (delivered) {
      const fulfillment = required(order.fulfillments?.find(row => !row.canceled_at && row.shipped_at), "prepared shipped fulfillment")
      await admin(`/admin/b2b/orders/${order.id}/fulfillments/${fulfillment.id}/mark-as-delivered`, "POST", {})
      order = await readOrder(order.id)
      assert.ok(order.items.some(item => Number(item.detail.delivered_quantity) > 0), "Native RMA requires delivered items")
    }
    return order
  }
  const inventoryLevel = async order => {
    const line = order.items.find(row => row.variant_id === fixture.variant_id)
    const inventoryId = line?.variant?.inventory_items?.[0]?.inventory?.id
    assert.ok(inventoryId, "Real managed inventory item required")
    const item = (await admin(`/admin/inventory-items/${inventoryId}?fields=*location_levels`)).inventory_item
    const level = item.location_levels.find(row => row.location_id === location.id)
    assert.ok(level)
    return { stocked: Number(level.stocked_quantity), reserved: Number(level.reserved_quantity) }
  }
  let authorizedOrderId, returnOrderId, returnedId
  await check("ORDER-01", async () => {
    const order = await prepareOrder()
    authorizedOrderId = order.id
    const exportSearch = required(order.email, "searchable transaction email")
    // Only two additional synthetic checkouts; existing seeded orders supply
    // the other search-text and personal-segment contrasts.
    const differentSearchId = required(fixture.ui_fixture?.order_id, "seed Company A Pending order with another email")
    const personalId = required(fixture.ui_fixture?.personal_order_id, "seed personal order for segment exclusion")
    const differentSearch = await readOrder(differentSearchId)
    assert.equal(differentSearch.company.id, companyId)
    assert.equal(differentSearch.status, "pending")
    assert.ok(differentSearch.email && differentSearch.email !== exportSearch, "Seed order must be a real search-text contrast")
    const personalBefore = (await admin(`/admin/orders/${personalId}?fields=id,email,status`)).order
    assert.equal(personalBefore.status, "pending", "Personal contrast must match the selected status")
    await admin(`/admin/orders/${personalId}`, "POST", { email: exportSearch })
    const personalContrast = (await admin(`/admin/orders/${personalId}?fields=id,email,status`)).order
    assert.equal(personalContrast.email, exportSearch)
    assert.equal(personalContrast.status, "pending")
    const companyB = required(fixture.company_ids.B, "second synthetic Company")
    assert.notEqual(companyB, companyId)
    const differentCompany = await prepareOrder({ company: companyB, contact: exportSearch })
    assert.equal(differentCompany.company.id, companyB)
    assert.equal(differentCompany.status, "pending")
    assert.equal(differentCompany.email, exportSearch)
    const cancellable = await prepareOrder({ contact: exportSearch })
    await admin(`/admin/b2b/orders/${cancellable.id}/cancel`, "POST", {})
    const differentStatus = await readOrder(cancellable.id)
    assert.equal(differentStatus.company.id, companyId)
    assert.equal(differentStatus.status, "canceled")
    assert.equal(differentStatus.email, exportSearch)
    const contrasts = {
      company: differentCompany.id, status: differentStatus.id,
      search: differentSearch.id, personal: personalContrast.id,
    }
    assert.equal(new Set([order.id, ...Object.values(contrasts)]).size, 5)
    preconditions.push({
      source: "Synthetic export counterexamples via API only; not UI coverage",
      additional_checkout_count: 2, expected_order_id: order.id,
      company_id: companyId, search_email: exportSearch, status: "pending", contrasts,
      native_personal_email_updated_by_api: personalContrast.id,
    })
    await go("/b2b/orders")
    const search = page.locator('main input[type="search"]').first()
    await search.fill(String(order.display_id))
    const row = page.getByRole("row").filter({ has: page.getByRole("cell", { name: `#${order.display_id}`, exact: true }) }).first()
    await row.waitFor()
    await row.click()
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    await reload()
    assert.equal((await readOrder(order.id)).company.id, companyId)
    await go("/b2b/orders")
    // All three merchant filters are set through the actual list controls.
    await click("Filter by company")
    await choose({ label: "Companies", scope: page.locator("main") }, company.name)
    const searched = page.waitForResponse(response => {
      const url = new URL(response.url())
      return response.request().method() === "GET" && url.pathname === "/admin/b2b/orders" &&
        url.searchParams.get("q") === exportSearch && url.searchParams.get("company_id") === companyId
    })
    await search.fill(exportSearch)
    const searchResponse = await searched
    assert.ok(searchResponse.ok(), "The exact UI Company/search request must complete successfully")
    await searchResponse.finished()
    const searchResult = await searchResponse.json()
    assert.deepEqual(new Set(searchResult.orders.map(row => row.id)), new Set([order.id, contrasts.status]), "Company/search UI results must contain only the two same-email Company A contrasts before filtering status")
    // Native DataTable debounces search, then replaces empty loading rows and
    // its menu with skeletons. Wait for the response's real rows before Status.
    await page.waitForFunction(({ displayIds, query }) => {
      const input = document.querySelector('main input[type="search"]')
      const rendered = [...document.querySelectorAll("main tbody tr")]
        .map(row => row.querySelector("td")?.textContent?.trim()).filter(Boolean).sort()
      const expected = displayIds.map(id => `#${id}`).sort()
      return input?.value === query && JSON.stringify(rendered) === JSON.stringify(expected)
    }, { displayIds: searchResult.orders.map(row => row.display_id), query: exportSearch })
    await row.waitFor({ state: "visible" })
    await action("Status")
    await page.locator('button[role="listitem"]').filter({ hasText: /^Pending$/ }).click()
    await page.keyboard.press("Escape")
    await row.waitFor()
    // These are result/expectation reads; export is triggered only by UI below.
    const readOrderPages = async (path, filters = {}) => {
      const rows = []
      for (let offset = 0; ; offset += 100) {
        const params = new URLSearchParams({ ...filters, fields: "id,email,status", limit: "100", offset: String(offset) })
        const result = await admin(`${path}?${params}`)
        rows.push(...result.orders)
        if (rows.length >= result.count) return rows
        assert.ok(result.orders.length, "Order result pagination stopped before its declared count")
      }
    }
    const selected = { q: exportSearch, status: "pending", company_id: companyId }
    const expectedOrders = await readOrderPages("/admin/b2b/orders", selected)
    const expectedIds = expectedOrders.map(row => row.id).sort()
    assert.deepEqual(expectedIds, [order.id], "All three filters must isolate exactly the initial Company A Pending order")
    assert.ok(expectedOrders.every(row => row.status === "pending" && row.company?.id === companyId))
    assert.ok(expectedOrders.every(row => row.email === exportSearch), "The full unique transaction email must narrow the order search, not just appear in its query")
    const personalOrders = await readOrderPages("/admin/orders")
    assert.ok(personalOrders.length, "A real personal order fixture is required to prove B2C exclusion from the CSV")
    const personalIds = new Set(personalOrders.map(row => row.id))
    assert.ok(personalIds.has(personalContrast.id), "The same-email personal contrast must remain in the native B2C segment")
    assert.ok(!personalIds.has(order.id), "Company order excluded from personal list scope")
    const notificationPath = "/admin/notifications?channel=feed&limit=100&fields=" + encodeURIComponent("+status,+provider_id")
    const previousNotifications = new Set((await admin(notificationPath)).notifications.map(row => row.id))
    await click("Export")
    const response = await mutation(() => click("Export", modal()), "/admin/b2b/orders/export")
    const exportQuery = Object.fromEntries(new URL(response.url()).searchParams)
    const { transaction_id: transactionId } = await response.json()
    assert.ok(transactionId, "Native export workflow must actually start")
    assert.equal(exportQuery.q, exportSearch, "Export must preserve visible search text")
    assert.equal(exportQuery.company_id, companyId, "Export must preserve the Company selected in the UI")
    assert.ok(Object.entries(exportQuery).some(([key, value]) => key.startsWith("status") && value === "pending"), "Export must preserve the status selected in the UI")
    notes.push({ id: "ORDER-01", export_query: exportQuery, export_status: response.status(), transaction_id: transactionId })
    await page.waitForURL(url => url.pathname === "/app/b2b/orders")

    let exportedNotification
    const deadline = Date.now() + 60_000
    while (Date.now() < deadline) {
      const current = (await admin(notificationPath)).notifications
        .filter(row => !previousNotifications.has(row.id) && row.data?.title === "Order export")
      for (const notification of current) {
        assert.notEqual(notification.status, "failure", `Order export feed delivery failed (provider ${notification.provider_id || "missing"}): ${notification.data?.description || "no description"}`)
        assert.doesNotMatch(notification.data?.description || "", /failed|error/i, "Native Order export reported a file/workflow failure")
        if (notification.status === "success" && notification.data?.file?.url) exportedNotification = notification
      }
      if (exportedNotification) break
      await page.waitForTimeout(500)
    }
    assert.ok(exportedNotification, `No successful native feed notification/file for export ${transactionId}; verify the synthetic consumer's feed notification and file providers`)
    const file = exportedNotification.data.file
    const fileUrl = new URL(file.url, base)
    assert.equal(fileUrl.origin, new URL(base).origin, `File provider points outside the isolated QA origin: ${fileUrl.origin}`)
    assert.match(file.filename, /order-exports\.csv$/)
    assert.equal(file.mimeType, "text/csv")
    // Native Bell has no accessible name; the topbar's only dialog trigger
    // (Customizer is a menu) opens the real Notifications drawer.
    // Status filter chips inside main also open dialogs. Scope to the actual
    // native Topbar (the sibling immediately preceding main), then visibility.
    const topbar = page.locator("main").locator("xpath=preceding-sibling::div[1]")
    const bell = topbar.locator('button[aria-haspopup="dialog"]:visible')
    assert.equal(await bell.count(), 1, "Exactly one visible native Bell trigger must be available in the Topbar")
    await bell.click()
    const notifications = page.getByRole("dialog", { name: "Notifications", exact: true })
    await notifications.waitFor({ state: "visible" })
    await page.waitForFunction(({ filename, url }) => [...document.querySelectorAll('[role="dialog"] a[download]')]
      .some(link => link.getAttribute("download") === filename && link.href === url), { filename: file.filename, url: fileUrl.href })
    let fileLink
    for (const link of await notifications.locator("a[download]").all()) {
      if (await link.getAttribute("download") === file.filename && new URL(await link.getAttribute("href"), base).href === fileUrl.href) fileLink = link
    }
    assert.ok(fileLink, "The new Order export notification must expose its real Download link")
    const [download] = await Promise.all([page.waitForEvent("download"), fileLink.click()])
    assert.equal(await download.failure(), null, "The native notification download must finish successfully")
    assert.equal(download.suggestedFilename(), file.filename)
    const stream = await download.createReadStream()
    assert.ok(stream, "The browser download must contain a readable file")
    const chunks = []
    for await (const chunk of stream) chunks.push(Buffer.from(chunk))
    const bytes = Buffer.concat(chunks)
    assert.ok(bytes.length, "The downloaded CSV must not be empty")
    const csv = bytes.toString("utf8")
    const rows = csv2json(csv)
    assert.ok(rows.length && Object.hasOwn(rows[0], "Order_ID"), "Expected native Order_ID CSV header")
    const actualIds = rows.map(row => row.Order_ID).sort()
    assert.equal(new Set(actualIds).size, actualIds.length, "Export must not duplicate order rows")
    assert.deepEqual(actualIds, expectedIds, "Downloaded order IDs must exactly match all three selected filters")
    for (const [filter, id] of Object.entries(contrasts)) {
      assert.ok(!actualIds.includes(id), `Downloaded CSV must exclude the explicit ${filter} counterexample ${id}`)
    }
    assert.ok(actualIds.every(id => !personalIds.has(id)), "Personal/B2C order IDs must be absent from the real downloaded CSV")
    await page.keyboard.press("Escape")
    return {
      transaction_id: transactionId, export_query: exportQuery,
      notification_id: exportedNotification.id, notification_status: exportedNotification.status,
      file_url: fileUrl.href, filename: file.filename, downloaded_bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      expected_order_ids: expectedIds, csv_order_ids: actualIds, excluded_counterexamples: contrasts,
      excluded_personal_order_ids: [...personalIds], csv_text: csv,
      boundary: "Declared checkout API prerequisites plus two synthetic contrast orders and personal email update; then UI filters, Export, Bell/Download and real CSV. Subsequent APIs only read expected orders and notification status.",
    }
  })
  await check("ORDER-02", async () => {
    await detail("orders", authorizedOrderId ?? completedOrderId)
    const order = await readOrder(authorizedOrderId ?? completedOrderId)
    await page.getByRole("heading", { name: `#${order.display_id}`, exact: true }).waitFor()
    await page.getByRole("heading", { name: "Payments", exact: true }).waitFor()
    await page.getByRole("heading", { name: "Customer", exact: true }).waitFor()
    assert.equal(order.company.id, companyId)
    assert.ok(order.b2b_context.id && order.billing_address.address_1 && order.shipping_address.phone)
    assert.ok(order.payment_collections.length && order.items.length)
    await page.getByText(order.email, { exact: true }).first().waitFor()
  })
  await check("ORDER-03", async () => {
    const id = required(authorizedOrderId, "ORDER-01")
    await detail("orders", id)
    const newEmail = `order-edit-${tag}@example.test`
    await action(/^(Edit )?Email$/i, { section: "Customer" })
    await modal().locator('input[name="email"]').fill(newEmail)
    await mutation(() => click("Save", modal()), `/admin/b2b/orders/${id}`)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${id}`)
    for (const [type, address] of [["shipping", "23 UI Shipping"], ["billing", "24 UI Billing"]]) {
      await action(new RegExp(`^(Edit )?${type} address$`, "i"), { section: "Customer" })
      await modal().locator('input[name="address_1"]').fill(address)
      await modal().locator('input[name="phone"]').fill("+33155667788")
      await mutation(() => click("Save", modal()), `/admin/b2b/orders/${id}`)
      await page.waitForURL(url => url.pathname === `/app/b2b/orders/${id}`)
      await reload()
      const order = await readOrder(id)
      assert.equal(order[`${type}_address`].address_1, address)
      assert.equal(order[`${type}_address`].phone, "+33155667788")
      assert.equal(order.company.id, companyId)
    }
    assert.equal((await readOrder(id)).email, newEmail)
  })
  await check("ORDER-04", async () => writeMetadata("orders", required(authorizedOrderId, "ORDER-01"), "merchant_ui", tag, true))
  await check("ORDER-05", async () => {
    const id = required(authorizedOrderId, "ORDER-01")
    await detail("orders", id)
    const before = await readOrder(id)
    const payment = required(paymentOf(before), "authorized payment")
    assert.ok(!payment.captured_at)
    await mutation(async () => { await click(/^Capture( payment)?$/); await confirm() }, `/admin/b2b/payments/${payment.id}/capture`)
    await reload()
    const captured = required(paymentOf(await readOrder(id)), "captured payment")
    assert.ok(captured.captured_at)
    assert.equal(Number(captured.amount), Number(payment.amount))
  })
  await check("ORDER-06", async () => {
    let order = await prepareOrder({ paid: true })
    fulfillmentOrderId = order.id
    // Checkout reserves automatically; remove those reservations as a declared
    // API prerequisite so the merchant's Allocate action can actually be tested.
    const reservations = (await admin(`/admin/b2b/reservations?line_item_id=${order.items[0].id}&limit=100`)).reservations
    for (const row of reservations) await admin(`/admin/b2b/reservations/${row.id}`, "DELETE")
    preconditions.push({ order_id: order.id, source: "Remove automatic checkout reservations through API to expose native Allocate action", reservation_ids: reservations.map(row => row.id) })
    await detail("orders", order.id)
    await click("Allocate items")
    await choose({ label: "Location", name: "location_id" }, location.name)
    await modal().locator('input[name^="quantity."]').first().fill("3")
    await mutation(() => click("Allocate items", modal()), "/admin/b2b/reservations")
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    const allocated = (await admin(`/admin/b2b/reservations?line_item_id=${order.items[0].id}`)).reservations
    assert.ok(allocated.some(row => Number(row.quantity) === 3 && row.location_id === location.id))
    const before = await inventoryLevel(await readOrder(order.id))
    await action("Fulfill items")
    await choose({ label: "Location", name: "location_id" }, location.name)
    await choose({ label: "Shipping method", name: "shipping_option_id" }, new RegExp(shipping.name))
    await mutation(() => click("Create Fulfillment", modal()), `/admin/b2b/orders/${order.id}/fulfillments`)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    await reload()
    order = await readOrder(order.id)
    const fulfillment = order.fulfillments.find(row => !row.canceled_at)
    assert.ok(fulfillment?.items.length)
    assert.equal(Number(order.items[0].detail.fulfilled_quantity), 3)
    const after = await inventoryLevel(order)
    assert.equal(after.stocked, before.stocked - 3)
  })
  await check("ORDER-07", async () => {
    const id = required(fulfillmentOrderId, "ORDER-06")
    await detail("orders", id)
    const before = await readOrder(id)
    const fulfillment = required(before.fulfillments.find(row => !row.canceled_at), "ORDER-06 fulfillment")
    await click("Mark as shipped")
    await click("Add tracking number", modal())
    const tracking = `TRACK-${tag}`
    await modal().locator('input[name="labels.0.tracking_number"]').fill(tracking)
    await modal().locator('input[name="labels.0.tracking_url"]').fill(`https://example.test/track/${tracking}`)
    await modal().locator('input[name="labels.0.label_url"]').fill(`https://example.test/label/${tracking}`)
    await mutation(() => click(/^Save|Mark as shipped$/), `/admin/b2b/orders/${id}/fulfillments/${fulfillment.id}/shipments`)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${id}`)
    await reload()
    const after = (await readOrder(id)).fulfillments.find(row => row.id === fulfillment.id)
    assert.ok(after.shipped_at)
    assert.ok(after.labels.some(row => row.tracking_number === tracking))
    shipmentId = fulfillment.id
  })
  await check("ORDER-08", async () => {
    let order = await prepareOrder({ fulfilled: true })
    await detail("orders", order.id)
    const fulfillment = order.fulfillments.find(row => !row.canceled_at)
    const stockBefore = await inventoryLevel(order)
    await mutation(async () => {
      await action("Cancel", { section: /^Fulfillment #/ })
      await confirm()
    }, `/admin/b2b/orders/${order.id}/fulfillments/${fulfillment.id}/cancel`)
    await reload()
    order = await readOrder(order.id)
    assert.ok(order.fulfillments.find(row => row.id === fulfillment.id).canceled_at)
    const after = await inventoryLevel(order)
    assert.equal(after.stocked, stockBefore.stocked + 3)
  })
  const selectInboundItem = async () => {
    // Native triggers are anchors without href, so getByRole(link) alone would
    // miss them. Click their visible text, then the actual stacked table checkbox.
    await modal().getByText("Add items", { exact: true }).first().click()
    const picker = required(await modal().elementHandle(), "native inbound item picker")
    await selectProductRow("Save")
    await picker.waitForElementState("hidden")
  }
  const returnReasons = async () => (await admin("/admin/return-reasons?limit=100")).return_reasons
  const addReason = async () => {
    const reasons = await returnReasons()
    assert.ok(reasons?.length, "Configured native return reason required")
    await action(/^Add (a )?Reason$/i, { scope: modal(), waitForCloseFocus: true })
    await choose({ label: "Reason", name: "items.0.reason_id", search: false }, reasons[0].label)
    return reasons[0]
  }
  const returnShipping = async () => {
    const options = (await admin("/admin/shipping-options?limit=100")).shipping_options
    const option = options.find(row => row.rules?.some(rule => rule.attribute === "is_return" && String(rule.value) === "true"))
    assert.ok(option, "Configured manual return shipping option required")
    return option
  }
  await check("ORDER-09", async () => {
    let order = await prepareOrder({ paid: true, fulfilled: true, shipped: true, delivered: true })
    returnOrderId = order.id
    const before = await inventoryLevel(order)
    await detail("orders", order.id)
    await action("Create Return", { section: "Summary" })
    await selectInboundItem()
    await addReason()
    const requestedUpdate = await mutation(
      () => modal().locator('input[name="items.0.quantity"]').fill("2"),
      /\/admin\/b2b\/returns\/[^/]+\/request-items\/[^/]+$/,
      "POST",
      request => request.postDataJSON()?.quantity === 2
    )
    assert.equal(requestedUpdate.request().postDataJSON().quantity, 2)
    await choose({ label: "Location", name: "location_id", search: false }, location.name)
    const option = await returnShipping()
    await choose({ label: "Return shipping", name: "option_id", search: false }, option.name)
    await mutation(async () => { await click("Confirm Return", modal()); await confirm() }, /\/admin\/b2b\/returns\/[^/]+\/request$/)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    const returns = (await admin("/admin/b2b/returns?order_id=" + order.id)).returns
    const listedReturn = returns.find(row => row.order_id === order.id)
    assert.ok(listedReturn?.id)
    const returned = (await admin(`/admin/b2b/returns/${listedReturn.id}`)).return
    assert.equal(Number(returned.items[0].quantity), 2, "Two units must be requested before receiving one")
    returnedId = returned.id
    await click("Receive items")
    const quantity = modal().locator('input[name="items.0.quantity"]')
    await quantity.fill("1")
    const submissionGesture = flavor === "core-dashboard" ? "Control+Enter without blur" : "Tab then Save"
    await mutation(async () => {
      if (flavor === "core-dashboard") await quantity.press("Control+Enter")
      else {
        await quantity.press("Tab")
        await click("Save", modal())
      }
    }, `/admin/b2b/returns/${returned.id}/receive/confirm`)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    await reload()
    order = await readOrder(order.id)
    assert.equal(Number(order.items[0].detail.return_received_quantity), 1)
    assert.equal((await inventoryLevel(order)).stocked, before.stocked + 1)
    const persisted = (await admin(`/admin/b2b/returns/${returned.id}`)).return
    assert.equal(persisted.location_id, location.id)
    assert.equal(persisted.items[0].reason_id, (await returnReasons())[0].id)
    assert.equal(Number(persisted.items[0].quantity), 2)
    assert.equal(persisted.status, "partially_received")
    assert.equal(Number(persisted.items[0].received_quantity), 1)
    await click("Receive items")
    const remaining = modal().locator('input[name="items.0.quantity"]')
    await remaining.waitFor({ state: "visible" })
    assert.equal(await remaining.inputValue(), "1", "Only the outstanding unit should be initialized")
    assert.equal(await remaining.getAttribute("max"), "1")
    await mutation(() => click("Save", modal()), `/admin/b2b/returns/${returned.id}/receive/confirm`)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    await reload()
    const completeOrder = await readOrder(order.id)
    assert.equal(Number(completeOrder.items[0].detail.return_received_quantity), 2)
    assert.equal((await inventoryLevel(completeOrder)).stocked, before.stocked + 2)
    const completeReturn = (await admin(`/admin/b2b/returns/${returned.id}`)).return
    assert.equal(completeReturn.status, "received")
    assert.equal(Number(completeReturn.items[0].quantity), 2)
    assert.equal(Number(completeReturn.items[0].received_quantity), 2)
    return { return_id: returned.id, requested_quantity: 2,
      first_receipt: { received_quantity: 1, inventory_delta: 1, submission_gesture: submissionGesture },
      second_receipt: { received_quantity: 1, cumulative_received_quantity: 2, inventory_delta: 2, status: completeReturn.status }, reloaded: true }
  })
  await check("ORDER-10", async () => {
    // An interrupted RMA may correctly leave an active change on its order.
    // Refund has an independent paid checkout prerequisite, not that RMA order.
    const id = (await prepareOrder({ paid: true })).id
    await detail("orders", id)
    const before = await readOrder(id)
    const payment = paymentOf(before)
    assert.ok(payment?.captured_at)
    await action("Refund")
    // Refund menu carries paymentId, avoiding an untested API payment selection.
    await modal().locator('input[name="amount"]').fill("1")
    await modal().locator('textarea[name="note"]').fill(`UI refund ${tag}`)
    await mutation(() => click("Save", modal()), `/admin/b2b/payments/${payment.id}/refund`)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${id}`)
    await reload()
    const refunds = paymentOf(await readOrder(id)).refunds
    const refund = refunds.find(row => row.note === `UI refund ${tag}`)
    assert.ok(refund)
    assert.equal(Number(refund.amount), 1)
  })
  const addOutbound = async () => {
    await modal().getByRole("heading", { name: "Outbound", exact: true }).locator("xpath=..").getByText("Add items", { exact: true }).click()
    const picker = required(await modal().elementHandle(), "native outbound item picker")
    await selectProductRow("Save")
    await picker.waitForElementState("hidden")
  }
  await check("ORDER-11", async () => {
    let order = await prepareOrder({ paid: true, fulfilled: true, shipped: true, delivered: true })
    await detail("orders", order.id)
    await action("Create Exchange", { section: "Summary" })
    await selectInboundItem()
    await choose({ label: "Location", name: "location_id", search: false }, location.name)
    await choose({ label: "Return shipping", name: "inbound_option_id", search: false }, (await returnShipping()).name)
    await addOutbound()
    await choose({ label: "Outbound shipping", name: "outbound_option_id", search: false }, new RegExp(shipping.name))
    await mutation(async () => { await click("Confirm Exchange", modal()); await confirm() }, /\/admin\/b2b\/exchanges\/[^/]+\/request$/)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    await reload()
    const exchanges = (await admin(`/admin/b2b/exchanges?order_id=${order.id}`)).exchanges
    const listedExchange = exchanges.find(row => row.order_id === order.id)
    assert.ok(listedExchange?.id)
    const exchange = (await admin(`/admin/b2b/exchanges/${listedExchange.id}`)).exchange
    assert.ok(exchange.additional_items?.length, "Native exchange detail persists its additional_items relation")
    order = await readOrder(order.id)
    assert.ok(order.items.some(row => row.detail.return_requested_quantity >= 1))
    assert.ok(order.items.some(row => row.id !== order.items[0].id && row.variant_id === fixture.variant_id), "Replacement line persisted")
  })
  await check("ORDER-12", async () => {
    let order = await prepareOrder({ paid: true, fulfilled: true, shipped: true, delivered: true })
    assert.equal(order.items.length, 1, "The inbound picker must have exactly the one prepared original line")
    const inboundItemId = required(order.items[0].id, "Prepared original claim line")
    await detail("orders", order.id)
    await action("Create Claim", { section: "Summary" })
    await selectInboundItem()
    const reasons = await returnReasons()
    const chosenReason = required(reasons[0], "Native return reason fixture")
    await action(/^Add (a )?Reason$/i, { scope: modal(), waitForCloseFocus: true })
    await choose({ label: "Reason", name: "inbound_items.0.reason_id", search: false }, chosenReason.label)
    await choose({ label: "Location", name: "location_id", search: false }, location.name)
    await choose({ label: "Return shipping", name: "inbound_option_id", search: false }, (await returnShipping()).name)
    await addOutbound()
    await choose({ label: "Outbound shipping", name: "outbound_option_id", search: false }, new RegExp(shipping.name))
    await mutation(async () => { await click("Confirm Claim", modal()); await confirm() }, /\/admin\/b2b\/claims\/[^/]+\/request$/)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    await reload()
    const claims = (await admin(`/admin/b2b/claims?order_id=${order.id}`)).claims
    const listedClaim = claims.find(row => row.order_id === order.id)
    assert.ok(listedClaim?.id)
    const claim = (await admin(`/admin/b2b/claims/${listedClaim.id}`)).claim
    assert.equal(claim.type, "replace")
    assert.equal(claim.order_id, order.id)
    assert.deepEqual(claim.claim_items, [], "RETURN_ITEM is persisted on Return; this workflow creates no WRITE_OFF_ITEM claim line")
    const returnId = required(claim.return_id, "Confirmed inbound claim must retain its native Return ID")
    const returned = (await admin(`/admin/b2b/returns/${returnId}`)).return
    assert.equal(returned.order_id, order.id)
    assert.equal(returned.claim_id, claim.id)
    assert.equal(returned.items.length, 1, "Exactly one inbound Return item persisted")
    const inbound = returned.items[0]
    assert.equal(inbound.item_id, inboundItemId)
    assert.equal(Number(inbound.quantity), 1)
    assert.equal(inbound.reason_id, chosenReason.id, "The reason selected through the actual UI must persist on the Return item")
    assert.equal(inbound.reason?.id, chosenReason.id)
    assert.equal(claim.additional_items.length, 1, "Exactly one replacement Claim item persisted")
    const outbound = claim.additional_items[0]
    assert.equal(Number(outbound.quantity), 1)
    const outboundItemId = required(outbound.item_id, "Replacement order line ID")
    assert.notEqual(outboundItemId, inboundItemId)
    order = await readOrder(order.id)
    assert.equal(order.items.length, 2, "Original and replacement lines persisted")
    const original = required(order.items.find(row => row.id === inboundItemId), "Persisted original line")
    assert.equal(Number(original.detail.return_requested_quantity), 1)
    const replacement = required(order.items.find(row => row.id === outboundItemId), "Persisted replacement line")
    assert.equal(replacement.variant_id, fixture.variant_id)
    assert.equal(Number(replacement.quantity), 1)
    return { claim_id: claim.id, return_id: returnId, inbound_item_id: inboundItemId, inbound_quantity: Number(inbound.quantity), reason_id: inbound.reason_id, outbound_item_id: outboundItemId, outbound_quantity: Number(outbound.quantity), reloaded: true }
  })
  await check("ORDER-13", async () => {
    let order = await prepareOrder()
    const originalId = order.items[0].id
    await detail("orders", order.id)
    await action("Edit order", { section: "Summary" })
    await inputValue(modal().locator('input[type="number"]').first(), 4)
    await modal().locator('input[name="note"]').fill(`UI order edit ${tag}`)
    await mutation(async () => { await click("Confirm Edit", modal()); await confirm() }, `/admin/b2b/order-edits/${order.id}/request`)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    await page.getByRole("heading", { name: "Order edit requested", exact: true }).waitFor()
    await mutation(() => click("Force confirm"), `/admin/b2b/order-edits/${order.id}/confirm`)
    await reload()
    order = await readOrder(order.id)
    assert.equal(Number(order.items.find(row => row.id === originalId).quantity), 4)
    // Also cover the merchant's cancel-edit path without reverting the confirmed edit.
    await action("Edit order", { section: "Summary" })
    await inputValue(modal().locator('input[type="number"]').first(), 5)
    await mutation(() => click("Cancel Edit", modal()), `/admin/b2b/order-edits/${order.id}`, "DELETE")
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${order.id}`)
    await reload()
    assert.equal(Number((await readOrder(order.id)).items.find(row => row.id === originalId).quantity), 4)
  })
  await check("ORDER-14", async () => {
    let order = await prepareOrder()
    await detail("orders", order.id)
    await mutation(async () => { await action("Cancel"); await confirm() }, `/admin/b2b/orders/${order.id}/cancel`)
    await reload()
    order = await readOrder(order.id)
    assert.ok(order.canceled_at)
    // A canceled order cannot be canceled again through its visible action.
    const triggers = page.locator('main button[aria-haspopup="menu"]')
    await triggers.first().click()
    const cancel = page.getByRole("menuitem", { name: "Cancel", exact: true })
    assert.equal(await cancel.getAttribute("aria-disabled"), "true")
    await page.keyboard.press("Escape")
  })
  await check("ORDER-15", async () => {
    await loadPrerequisites()
    const shippingAddress = addresses.find(row => row.kind === "shipping")
    const billingAddress = addresses.find(row => row.kind === "billing")
    const variant = product.variants.find(row => row.id === fixture.variant_id)
    assert.ok(shippingAddress && billingAddress && variant, "Owned shipping/billing addresses and the catalogue variant are required")
    const buyer = (await admin(`/admin/b2b/buyers/${fixture.customer_ids.alice}`)).customer
    const merchant = (await admin("/admin/users/me")).user
    const contact = `merchant-ui-${tag}@example.test`
    const phone = "+33177889900"
    await go("/b2b/orders")
    const createLink = page.getByRole("link", { name: "Create order", exact: true })
    assert.equal(new URL(await createLink.getAttribute("href"), base).pathname, "/app/b2b/orders/create")
    await createLink.click()
    await page.waitForURL(url => url.pathname === "/app/b2b/orders/create")
    await page.getByRole("heading", { name: "Create order", exact: true }).waitFor()
    await choose({ label: "Companies" }, company.name)
    await modal().getByRole("textbox", { name: "Order email", exact: true }).fill(contact)
    await modal().getByRole("textbox", { name: /Delivery phone override/ }).fill(phone)
    await choose({ label: "Regions", search: false }, `${region.name} (${region.currency_code.toUpperCase()})`)
    await choose({ label: "Sales channels", search: false }, channel.name)
    await choose({ label: "Employee contacts", search: false }, buyer.email)
    await choose({ label: "Shipping addresses", search: false }, `${shippingAddress.label} · ${shippingAddress.city}`)
    const variantOption = variant.sku ? literal(variant.sku) : new RegExp(`${literal(product.title).source}.*${literal(variant.title).source}`)
    await choose({ label: "Product variants", search: false }, variantOption)
    await click("Add variant", modal())
    await inputValue(modal().getByRole("spinbutton", { name: "Quantity", exact: true }), 2)
    const response = await mutation(() => click(/^Create(?: B2B)? order$/i, modal()), "/admin/b2b/orders")
    assert.equal(response.status(), 201)
    const submitted = response.request().postDataJSON()
    assert.equal(submitted.company_id, companyId)
    assert.equal(submitted.customer_id, buyer.id)
    assert.equal(submitted.shipping_address_id, shippingAddress.id)
    assert.equal(submitted.shipping_phone, phone)
    assert.equal(submitted.region_id, fixture.region_id)
    assert.equal(submitted.sales_channel_id, fixture.sales_channel_id)
    assert.deepEqual(submitted.items, [{ variant_id: fixture.variant_id, quantity: 2 }])
    const createdId = (await response.json()).order.id
    resources.orders.push(createdId)
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${createdId}`)
    await reload()
    const fields = `${orderFields},region_id,sales_channel_id,item_total,tax_total,credit_line_total`
    const readCreated = async () => (await admin(`/admin/b2b/orders/${createdId}?fields=${encodeURIComponent(fields)}`)).order
    const created = await readCreated()
    assert.equal(created.company.id, companyId)
    assert.equal(created.customer_id ?? created.b2b_context.customer_id, buyer.id)
    assert.equal(created.email, contact)
    assert.equal(created.region_id, fixture.region_id)
    assert.equal(created.sales_channel_id, fixture.sales_channel_id)
    assert.equal(created.currency_code, company.currency_code)
    assert.equal(created.status, "pending")
    assert.equal(created.b2b_context.origin, "admin")
    assert.equal(created.b2b_context.placed_by_actor_type, "user")
    assert.equal(created.b2b_context.placed_by_actor_id, merchant.id)
    assert.equal(created.b2b_context.snapshot.company.id, companyId)
    assert.equal(created.b2b_context.snapshot.contact_email, contact)
    assert.equal(created.shipping_address.address_1, shippingAddress.address_1)
    assert.equal(created.shipping_address.city, shippingAddress.city)
    assert.equal(created.shipping_address.phone, phone)
    assert.equal(created.billing_address.address_1, billingAddress.address_1)
    assert.equal(created.items.length, 1)
    const item = created.items[0]
    assert.equal(item.variant_id, fixture.variant_id)
    assert.equal(Number(item.quantity), 2)
    assert.ok(Number(item.unit_price) > 0 && Number(item.total) > 0)
    // This form selects a delivery address, not a shipping rate. Native money
    // is calculated by the Company workflow; no invented flat price is sent.
    assert.equal(Number(created.shipping_total), 0)
    assert.equal(Number(created.credit_line_total || 0), 0)
    assert.ok(Math.abs(Number(created.total) - Number(created.item_total)) < 0.005)
    assert.ok(Math.abs(Number(created.item_total) - Number(item.total)) < 0.005)
    const financials = { quantity: Number(item.quantity), unit_price: Number(item.unit_price), total: Number(created.total), currency: created.currency_code }
    const totalLabel = new Intl.NumberFormat("en", { style: "currency", currency: created.currency_code }).format(Number(created.total))
    await page.getByText(totalLabel, { exact: true }).first().waitFor()
    await page.locator('ol a[href$="/b2b/orders"]').first().click()
    await page.waitForURL(url => url.pathname === "/app/b2b/orders")
    await page.locator('main input[type="search"]').first().fill(contact)
    const listed = page.getByRole("row").filter({ has: page.getByRole("cell", { name: `#${created.display_id}`, exact: true }) }).first()
    await listed.waitFor()
    await listed.click()
    await page.waitForURL(url => url.pathname === `/app/b2b/orders/${createdId}`)
    await reload()
    const reopened = await readCreated()
    assert.equal(reopened.company.id, companyId)
    assert.equal(reopened.b2b_context.id, created.b2b_context.id)
    assert.deepEqual({ quantity: Number(reopened.items[0].quantity), unit_price: Number(reopened.items[0].unit_price), total: Number(reopened.total), currency: reopened.currency_code }, financials)
    assert.equal((await admin(`/admin/orders?id=${createdId}&fields=id`)).orders.length, 0, "Merchant Company order must stay out of native personal orders")
    return { order_id: createdId, source: "Merchant Create order link and actual UI form, list reopen and reload", company_id: companyId, customer_id: buyer.id, shipping_address_id: shippingAddress.id, financials, boundary: "Only prerequisite/verification reads use APIs; this order is created by the real merchant form POST" }
  })
  return { resources, preconditions, notes, completed_order_id: completedOrderId, fulfillment_order_id: fulfillmentOrderId, shipment_id: shipmentId, return_id: returnedId }
}
