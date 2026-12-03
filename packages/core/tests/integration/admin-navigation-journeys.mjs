// Real merchant UI journeys. The shared runner owns login, traces, console/network
// checks, screenshots and isolated synthetic fixtures; no business responses are mocked.
export async function runNavigationJourneys({ page, base, admin, fixture, check, runId, flavor, assert }) {
  const dashboard = /dashboard/.test(flavor)
  const ui = `${base.replace(/\/$/, "")}/app`
  const notes = []
  const go = async (path) => {
    await page.goto(`${ui}${path}`)
    await page.locator("main").waitFor({ state: "visible" })
  }
  const breadcrumb = () => page.locator("ol").first()
  const context = async (name) => {
    if (dashboard) await breadcrumb().getByText(name, { exact: true }).waitFor({ state: "visible" })
  }
  const noError = async () => {
    assert.equal(await page.getByText(/An unexpected error occurred|Something went wrong|Page not found/i).count(), 0)
  }
  const menuClick = async (path) => {
    const link = page.locator(`aside a[href$="${path}"]`).first()
    await link.waitFor({ state: "visible" })
    await link.click()
    await page.waitForURL(url => url.pathname === `/app${path}`)
    await noError()
  }
  let productId
  let customerId
  const title = `NAV ${runId} ${flavor}`

  await check("CATALOGUE-01", async () => {
    await go("/products")
    await page.getByRole("link", { name: "Create", exact: true }).click()
    const createDialog = page.locator('[role="dialog"]:visible').last()
    const titleInput = createDialog.locator('input[name="title"]:visible').first()
    await titleInput.waitFor({ state: "visible" })
    await titleInput.fill(title)
    await createDialog.getByRole("button", { name: /^Save as draft$/i }).click()
    await page.waitForURL(/\/products\/prod_[^/]+$/)
    productId = new URL(page.url()).pathname.split("/").at(-1)
    assert.ok(productId.startsWith("prod_"))
    await page.reload()
    await page.getByRole("heading", { name: title, exact: true }).waitFor()
    assert.equal((await admin(`/admin/products/${productId}`)).product.title, title)
    // Open the existing native editor from the product action menu.
    await page.locator('main button[aria-haspopup="menu"]').first().click()
    await page.getByRole("menuitem", { name: "Edit", exact: true }).click()
    await page.locator('[role="dialog"]:visible').last().getByRole("textbox", { name: "Title", exact: true }).fill(`${title} edited`)
    await page.getByRole("button", { name: "Save", exact: true }).click()
    await page.waitForURL(url => url.pathname === `/app/products/${productId}`)
    await page.reload()
    await page.getByRole("heading", { name: `${title} edited`, exact: true }).waitFor()
    assert.equal((await admin(`/admin/products/${productId}`)).product.title, `${title} edited`)
  })

  if (dashboard) {
    await check("NAV-01", async () => {
      await go("/products")
      for (const [path, label] of [["/products", "Products"], ["/collections", "Collections"], ["/categories", "Categories"], ["/product-options", "Options"], ["/inventory", "Inventory"]]) {
        await menuClick(path)
        await context("Catalogue")
        await breadcrumb().getByText(label, { exact: true }).waitFor()
      }
      productId ??= (await admin("/admin/products?limit=1")).products[0]?.id
      assert.ok(productId, "A real product must exist to exercise nested breadcrumbs")
      await go(`/products/${productId}`)
      await context("Catalogue")
      await breadcrumb().getByRole("link", { name: "Products", exact: true }).waitFor()
      await go(`/products/${productId}/edit`)
      await context("Catalogue")
      await page.locator('input[name="title"]').waitFor()
    })
  }

  await check("NAV-02", async () => {
    for (const [family, label, key] of [["orders", "Orders", "orders"], ["draft-orders", "Draft Orders", "draft_orders"], ["price-lists", "Price Lists", "price_lists"], ["promotions", "Promotions", "promotions"], ["campaigns", "Campaigns", "campaigns"]]) {
      await go(`/b2b/${family}`)
      await context("B2B")
      await page.getByRole("heading", { name: new RegExp(`^${label}$`, "i") }).first().waitFor()
      assert.equal(await page.getByRole("heading", { name: /^B2B (orders|draft orders|price lists|promotions|campaigns)$/i }).count(), 0)
      const rows = (await admin(`/admin/b2b/${family}?limit=1`))[key]
      assert.ok(rows?.[0], `NAV-02 needs a real ${family} fixture for its detail/parent journey`)
      if (rows?.[0]) {
        await go(`/b2b/${family}/${rows[0].id}`)
        await context("B2B")
        await breadcrumb().getByRole("link", { name: new RegExp(`^${label}$`, "i") }).waitFor()
        const parent = breadcrumb().getByRole("link", { name: new RegExp(`^${label}$`, "i") })
        await parent.click()
        await page.waitForURL(url => url.pathname === `/app/b2b/${family}`)
      }
      await noError()
    }
  })

  if (dashboard) {
    await check("NAV-03", async () => {
      for (const [family, label] of [["orders", "Orders"], ["price-lists", "Price Lists"], ["promotions", "Promotions"], ["campaigns", "Campaigns"]]) {
        await go(`/${family}`)
        await context("B2C")
        await breadcrumb().getByText(label, { exact: true }).waitFor()
        assert.equal(new URL(page.url()).pathname.includes("/b2b/"), false)
        await noError()
      }
    })
    await check("NAV-04", async () => {
      productId ??= (await admin("/admin/products?limit=1")).products[0]?.id
      assert.ok(productId)
      const listedProduct = (await admin(`/admin/products/${productId}`)).product
      await go(`/products?q=${encodeURIComponent(listedProduct.title)}`)
      const search = new URL(page.url()).search
      // Use the selected real product even if the separate creation case failed.
      // A real row click keeps Shell mounted so remembered search is meaningful.
      const row = page.getByRole("row").filter({ hasText: listedProduct.title }).first()
      await row.waitFor()
      await row.click()
      await page.waitForURL(url => url.pathname === `/app/products/${productId}`)
      await breadcrumb().getByRole("link", { name: "Products", exact: true }).click()
      await page.waitForURL(url => url.pathname === "/app/products" && url.search === search)
      await context("Catalogue")
    })
  }

  await check("NAV-05", async () => {
    const product = (await admin(`/admin/products/${fixture.product_id}`)).product
    const targets = [{ q: product.title, name: product.title, value: `product:${product.id}`, path: `/products/${product.id}`, context: "Catalogue" }]
    // Native Medusa registers catalogue resources, but no Core Company entity.
    // Dashboard maps its registered native commerce targets through useSpacePath.
    if (dashboard) {
      const customer = (await admin(`/admin/b2b/buyers/${fixture.customer_ids.alice}`)).customer
      const order = (await admin("/admin/b2b/orders?limit=1")).orders[0]
      assert.ok(order, "Company order fixture required for scoped Dashboard search")
      targets.push(
        { q: customer.email, name: customer.email, value: `customer:${customer.id}`, path: `/b2b/buyers/${customer.id}`, context: "B2B" },
        { q: String(order.display_id), name: `#${order.display_id}`, value: `order:${order.id}`, path: `/b2b/orders/${order.id}`, context: "B2B" },
      )
    }
    notes.push({ id: "NAV-05", boundary: dashboard ? "Registered catalogue and scoped native commerce entities; Company list has its own search" : "Native registered catalogue search; no Core global Company entity is installed", destinations: targets.map(target => target.path) })
    for (const target of targets) {
      await go("/b2b/orders")
      await page.getByRole("button", { name: /Search/ }).first().click()
      await page.getByRole("combobox").last().fill(target.q)
      // An Order subtitle can contain the same email as a Buyer result.
      // Use the real Command.Item identity exposed by the registered entity.
      const result = page.locator(`[role="option"][data-value="${target.value}"]`).filter({ hasText: target.name })
      await result.waitFor()
      await result.click()
      await page.waitForURL(url => url.pathname === `/app${target.path}`)
      await page.reload()
      await context(target.context)
      await noError()
    }
  })

  if (dashboard) {
    const setMode = async (mode, label) => {
      await go("/settings/commerce")
      await page.getByRole("radio", { name: new RegExp(label) }).click()
      const save = page.getByRole("button", { name: "Save", exact: true })
      if (await save.isEnabled()) {
        await Promise.all([
          page.waitForResponse(response => response.url().endsWith("/admin/b2b/settings/commerce") && response.request().method() === "POST" && response.ok()),
          save.click(),
        ])
        await page.getByText("Commerce mode saved", { exact: true }).waitFor()
      }
      assert.equal((await admin("/admin/b2b/settings/commerce")).commerce.mode, mode)
      await page.reload()
      await page.getByRole("radio", { name: new RegExp(label) }).waitFor()
    }
    await check("NAV-07", async () => {
      try {
        await setMode("b2b_only", "B2B only")
        await go("/orders")
        await page.waitForURL(url => url.pathname === "/app/b2b/orders")
        await context("B2B")
        assert.equal(await page.locator('aside a[href$="/app/orders"]').count(), 0)
        await menuClick("/products")
        await context("Catalogue")
        await page.reload()
        await context("Catalogue")
      } finally {
        // Restore the shared synthetic fixture for the remaining merchant journeys.
        await go("/settings/commerce")
        await page.getByRole("radio", { name: /B2C and B2B/ }).click()
        const save = page.getByRole("button", { name: "Save", exact: true })
        if (await save.isEnabled()) await Promise.all([
          page.waitForResponse(response => response.url().endsWith("/admin/b2b/settings/commerce") && response.request().method() === "POST" && response.ok()),
          save.click(),
        ])
      }
    })
    await check("NAV-06", async () => {
      await go("/settings/commerce")
      await page.getByRole("radio", { name: /B2C and B2B/ }).waitFor()
      assert.equal((await admin("/admin/b2b/settings/commerce")).commerce.mode, "mixed")
      await go("/products")
      await page.reload()
      await menuClick("/orders")
      await context("B2C")
      await menuClick("/b2b/orders")
      await context("B2B")
      await menuClick("/products")
      await context("Catalogue")
    })
  } else {
    notes.push({ ids: ["NAV-06", "NAV-07"], not_applicable: "Core 1.0.2 has no native Admin Settings/Commerce route; Dashboard owns the UI commerce mode selector" })
  }

  await check("CATALOGUE-02", async () => {
    const items = (await admin("/admin/inventory-items?limit=100&fields=*location_levels")).inventory_items
    const item = items.find(row => row.location_levels?.length)
    assert.ok(item, "Synthetic fixture needs an inventory item with a stock location")
    const level = item.location_levels[0]
    const original = Number(level.stocked_quantity)
    const quantity = original + 7
    const location = (await admin(`/admin/stock-locations/${level.location_id}`)).stock_location
    const openEditor = async () => {
      await page.getByRole("row").filter({ hasText: location.name }).first().locator('button[aria-haspopup="menu"]').click()
      await page.getByRole("menuitem", { name: "Edit", exact: true }).click()
    }
    await go(`/inventory/${item.id}`)
    await openEditor()
    const input = page.locator('input[name="stocked_quantity"]')
    await input.fill(String(quantity))
    await page.getByRole("button", { name: "Save", exact: true }).click()
    await page.waitForURL(url => url.pathname === `/app/inventory/${item.id}`)
    await page.reload()
    let persisted = (await admin(`/admin/inventory-items/${item.id}?fields=*location_levels`)).inventory_item
    assert.equal(Number(persisted.location_levels.find(row => row.location_id === level.location_id).stocked_quantity), quantity)
    await context("Catalogue")
    // Restore stock through the same actual editor for other workflow tests.
    await openEditor()
    await page.locator('input[name="stocked_quantity"]').fill(String(original))
    await page.getByRole("button", { name: "Save", exact: true }).click()
    await page.waitForURL(url => url.pathname === `/app/inventory/${item.id}`)
  })

  await check("CATALOGUE-03", async () => {
    await go("/customers")
    await page.getByRole("link", { name: "Create", exact: true }).click()
    const email = `nav-${String(runId).replace(/[^a-zA-Z0-9]/g, "")}-${flavor}@example.test`
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="first_name"]').fill("Navigation")
    await page.locator('input[name="last_name"]').fill("Personal")
    await page.getByRole("button", { name: "Create", exact: true }).click()
    await page.waitForURL(/\/customers\/cus_[^/]+$/)
    customerId = new URL(page.url()).pathname.split("/").at(-1)
    await page.reload()
    assert.equal((await admin(`/admin/customers/${customerId}`)).customer.email, email)
    await page.locator('main button[aria-haspopup="menu"]').first().click()
    await page.getByRole("menuitem", { name: "Edit", exact: true }).click()
    await page.locator('input[name="first_name"]').fill("Navigation edited")
    await page.getByRole("button", { name: "Save", exact: true }).click()
    await page.waitForURL(url => url.pathname === `/app/customers/${customerId}`)
    await page.reload()
    assert.equal((await admin(`/admin/customers/${customerId}`)).customer.first_name, "Navigation edited")
    await go(`/customers?q=${encodeURIComponent(email)}`)
    await page.getByRole("row").filter({ hasText: email }).first().waitFor()
  })

  await check("CATALOGUE-04", async () => {
    const personal = (await admin("/admin/orders?limit=100")).orders
    const business = (await admin("/admin/b2b/orders?limit=100")).orders
    assert.ok(business.length, "Company order fixture required for separation check")
    assert.ok(personal.length, "Personal order fixture required for separation check")
    const businessIds = new Set(business.map(order => order.id))
    assert.ok(personal.every(order => !businessIds.has(order.id)))
    await go("/orders")
    await context("B2C")
    for (const order of business) {
      assert.equal(await page.locator(`a[href$="/orders/${order.id}"]`).count(), 0)
    }
    const personalContextRequests = []
    const recordCompanyContext = request => {
      if (new URL(request.url()).pathname === `/admin/b2b/orders/${personal[0].id}/context`) personalContextRequests.push(request.url())
    }
    page.on("request", recordCompanyContext)
    try {
      await go(`/orders/${personal[0].id}`)
      await page.getByRole("heading", { name: `#${personal[0].display_id}`, exact: true }).waitFor()
      await page.getByRole("heading", { name: "Customer", exact: true }).waitFor()
      await noError()
      await context("B2C")
      assert.deepEqual(personalContextRequests, [], "Personal order must never request the B2B context endpoint")
      assert.equal(await page.getByRole("heading", { name: "B2B order", exact: true }).count(), 0)
      assert.equal(await page.getByText("The company owns this purchase.", { exact: false }).count(), 0)
      assert.equal(await page.locator("main").getByRole("alert").count(), 0, "Personal detail must not render a Company resource error")
    } finally {
      page.off("request", recordCompanyContext)
    }
    await go(`/b2b/orders/${business[0].id}`)
    await noError()
    await context("B2B")
  })

  if (!dashboard) await check("NAV-08", async () => {
    await go("/b2b/companies")
    await page.getByRole("heading", { name: "Companies", exact: true }).waitFor()
    await go("/b2b/orders/create")
    await page.getByRole("heading", { name: "Create order", exact: true }).waitFor()
    await page.getByRole("dialog", { name: "Create order", exact: true }).waitFor()
    assert.equal(await page.getByText("B2B / Create order", { exact: true }).count(), 0)
    await page.getByRole("dialog", { name: "Create order", exact: true }).getByRole("button", { name: "Cancel", exact: true }).click()
    await page.waitForURL(url => url.pathname === "/app/b2b/orders")
  })
  return { notes, product_id: productId, customer_id: customerId }
}
