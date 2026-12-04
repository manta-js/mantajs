/** Merchant journeys against a real installed Core, optionally with Dashboard.
 * Fixture API calls prepare Companies/groups only. Commercial creation and edits
 * below use the visible native forms; HTTP reads verify persisted effects. */
export async function runCommercialJourneys({ page, base, admin, fixture, check, runId, flavor, assert }) {
  const suffix = `${runId}-${flavor}`.replace(/[^a-zA-Z0-9]/g, "").slice(-28);
  const goto = async (path) => { await page.goto(`${base}/app/b2b/${path}`); };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const commit = async (action, method = "POST") => {
    const [response] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === method && new URL(response.url()).pathname.startsWith("/admin/")),
      Promise.resolve().then(action),
    ]);
    assert.ok(response.ok(), `${method} ${new URL(response.url()).pathname}: ${response.status()}`);
    return response;
  };
  const save = () => commit(() => button("Save").click());
  const persisted = async (family, id) => (await admin(`/admin/b2b/${family}/${id}`))[family === "price-lists" ? "price_list" : family.slice(0, -1)];
  const company = (await admin(`/admin/b2b/companies/${fixture.company_ids.A}`)).company;
  const product = (await admin(`/admin/products/${fixture.product_id}`)).product;
  const group = (await admin("/admin/b2b/company-groups", "POST", { name: `Commercial group ${suffix}` })).company_group;
  await admin(`/admin/b2b/company-groups/${group.id}/companies`, "POST", { company_ids: [company.id] });
  const select = async (label, text) => {
    const field = page.getByRole("combobox", { name: label, exact: true });
    await field.fill(text);
    await page.getByRole("option", { name: text, exact: true }).waitFor();
    await field.press("ArrowDown");
    await field.press("ArrowUp");
    const activeId = await field.getAttribute("aria-activedescendant");
    assert.ok(activeId, "Keyboard selection must have an active option");
    assert.equal(await page.locator(`[id="${activeId}"]`).innerText(), text, "Keyboard focus must match the requested resource before Enter");
    await field.press("Enter");
    if (await field.getAttribute("aria-expanded") === "true") await field.press("Escape");
  };
  const targetCreation = async () => { await select("Companies", company.name); await select("Company groups", group.name); };
  const captureSave = async (family, action, method = "POST") => {
    const [result] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === method && new URL(response.url()).pathname === `/admin/b2b/${family}`),
      Promise.resolve().then(action),
    ]);
    assert.ok(result.ok(), `${method} ${family}: ${result.status()} ${await result.text()}`);
    return result.json();
  };
  const audience = async (family, id) => {
    await goto(`${family}/${id}`);
    const heading = page.getByRole("heading", { name: "Company audience", exact: true });
    await heading.locator("..").getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByRole("dialog").waitFor();
  };
  const checkAudience = async (family, id) => {
    const data = await admin(`/admin/b2b/${family}/${id}/audience`);
    assert.deepEqual(data.company_ids, [company.id]);
    assert.deepEqual(data.company_group_ids, [group.id]);
  };
  const requireId = (id, what) => assert.ok(id, `${what} creation prerequisite failed; this journey has not passed`);
  let campaignId, priceId, saleId, promotionId, productPromotionId, buyGetPromotionId;
  const otherPromotions = [];

  await check("CAMPAIGN-01", async () => {
    await goto("campaigns");
    await page.getByRole("heading", { name: "Campaigns", exact: true }).waitFor();
    await page.getByRole("link", { name: "Create", exact: true }).click();
    await page.locator('input[name="name"]').fill(`Campaign ${suffix}`);
    await page.locator('input[name="campaign_identifier"]').fill(`campaign-${suffix}`);
    await page.locator('input[name="budget.limit"]').fill("57");
    const { campaign } = await captureSave("campaigns", () => button("Create").click());
    campaignId = campaign.id;
    await page.reload();
    const reopened = await persisted("campaigns", campaignId);
    assert.equal(reopened.name, `Campaign ${suffix}`);
    assert.equal(reopened.budget.limit, 57);
  });

  const createPriceList = async (type) => {
    await goto("price-lists/create");
    await page.locator('input[name="title"]').fill(`${type} ${suffix}`);
    await page.locator('textarea[name="description"]').fill(`Commercial ${type} prices ${suffix}`);
    await page.getByRole("radio", { name: type === "override" ? /Override/ : /Sale/, exact: false }).click();
    await targetCreation();
    assert.equal(await page.getByText("Customer Groups", { exact: true }).count(), 0);
    await button("Continue").click();
    const row = page.getByRole("row").filter({ hasText: product.title });
    await row.getByRole("checkbox").check();
    await button("Continue").click();
    const amount = page.locator(`input[name="products.${fixture.product_id}.variants.${fixture.variant_id}.currency_prices.eur.0.amount"]`);
    await amount.fill(type === "override" ? "73" : "67");
    await amount.press("Tab");
    const { price_list } = await captureSave("price-lists", save);
    await checkAudience("price-lists", price_list.id);
    const prices = await admin(`/admin/b2b/price-lists/${price_list.id}/prices`);
    assert.ok(prices.prices.some((price) => Number(price.amount) === (type === "override" ? 73 : 67)));
    await page.reload();
    return price_list.id;
  };
  await check("PRICING-01", async () => { priceId = await createPriceList("override"); });
  await check("PRICING-02", async () => { saleId = await createPriceList("sale"); });
  await check("PRICING-03", async () => {
    requireId(priceId, "Price list");
    await goto(`price-lists/${priceId}/edit`);
    await page.locator('input[name="title"]').fill(`Negotiated ${suffix}`);
    await page.locator('textarea[name="description"]').fill("Merchant-edited company pricing");
    await save();
    await goto(`price-lists/${priceId}/configuration`);
    assert.equal(await page.getByText("Customer Groups", { exact: true }).count(), 0);
    await save();
    await page.reload();
    assert.equal((await persisted("price-lists", priceId)).title, `Negotiated ${suffix}`);
  });
  await check("PRICING-04", async () => {
    requireId(priceId, "Price list");
    await audience("price-lists", priceId);
    await page.getByRole("combobox", { name: "Companies", exact: true }).waitFor();
    await page.getByRole("dialog").getByRole("button", { name: `Remove ${company.name}`, exact: true }).waitFor();
    await page.getByRole("dialog").getByRole("button", { name: `Remove ${group.name}`, exact: true }).waitFor();
    assert.ok((await page.getByRole("dialog").innerText()).includes(company.name));
    assert.ok((await page.getByRole("dialog").innerText()).includes(group.name));
    assert.equal(await button("Previous").count(), 0);
    assert.equal(await button("Next").count(), 0);
    await commit(() => button("Save audience").click());
    await page.reload();
    await checkAudience("price-lists", priceId);
  });

  const createPromotion = async (template, code, options = {}) => {
    await goto("promotions/create");
    await page.getByRole("radio", { name: template, exact: true }).click();
    await button("Continue").click();
    await page.locator('input[name="code"]').fill(code);
    const status = page.getByRole("radio", { name: "Active", exact: true });
    await status.click();
    if (await page.locator('input[name="application_method.value"]').count()) {
      const amount = page.locator('input[name="application_method.value"]');
      if (await amount.isDisabled()) {
        const currency = page.locator('input[role="combobox"]:not([aria-label="Companies"]):not([aria-label="Company groups"])').first();
        await currency.fill("eur");
        await page.getByRole("option", { name: /EUR|Euro/i }).first().click();
      }
      await amount.fill(options.value || "12");
    }
    await targetCreation();
    if (options.configure) await options.configure();
    await button("Continue").click();
    if (options.campaign) {
      await page.getByRole("radio", { name: /Existing campaign/i }).click();
      const field = page.getByRole("combobox");
      const campaignSearch = options.campaignName || `Campaign ${suffix}`;
      await field.fill(campaignSearch);
      await page.getByRole("option", { name: options.campaignName ? campaignSearch.toUpperCase() : new RegExp(suffix, "i"), exact: !!options.campaignName }).click();
    }
    const { promotion } = await captureSave("promotions", save);
    await page.reload();
    await checkAudience("promotions", promotion.id);
    return promotion.id;
  };
  await check("PROMOTION-01", async () => {
    promotionId = await createPromotion("Percentage off order", `PCT${suffix}`, { campaign: !!campaignId });
    const promotion = await persisted("promotions", promotionId);
    assert.equal(promotion.application_method.type, "percentage");
    assert.equal(Number(promotion.application_method.value), 12);
    if (campaignId) assert.equal(promotion.campaign_id || promotion.campaign?.id, campaignId);
  });
  await check("PROMOTION-02", async () => {
    const id = await createPromotion("Amount off order", `AMT${suffix}`, { value: "7" }); otherPromotions.push(id);
    const cart = await pricedCart(company.id, (await persisted("promotions", id)).code);
    assert.equal(Number(cart.discount_subtotal), 7);
  });
  await check("PROMOTION-03", async () => { otherPromotions.push(await createPromotion("Percentage off product", `PROD${suffix}`, { configure: async () => {
    await page.locator('input[name="application_method.max_quantity"]').fill("2");
    const section = page.getByRole("heading", { name: "What items will the promotion be applied to?", exact: true }).locator("..");
    await section.getByRole("button", { name: "Add condition", exact: true }).click();
    await section.locator('button[role="combobox"]').first().click();
    await page.getByRole("option", { name: "Product", exact: true }).click();
    await section.locator('button[role="combobox"]').nth(1).click();
    await page.getByRole("option", { name: /In|Equal/, exact: true }).first().click();
    await section.locator('input[role="combobox"]').fill(product.title);
    await page.getByRole("option", { name: product.title, exact: true }).click();
  } }));
    const id = otherPromotions.at(-1);
    productPromotionId = id;
    const cart = await pricedCart(company.id, (await persisted("promotions", id)).code);
    assert.ok(Math.abs(Number(cart.discount_subtotal) - Number(cart.items[0].unit_price) * 2 * 0.12) < 0.02);
  });
  await check("PROMOTION-04", async () => { otherPromotions.push(await createPromotion("Buy X Get Y", `BUYGET${suffix}`, { configure: async () => {
    for (const heading of ["What items will the promotion be applied to?", "What needs to be in the cart to unlock the promotion?"]) {
      const section = page.getByRole("heading", { name: heading, exact: true }).locator("..");
      await section.locator('input[role="combobox"]').fill(product.title);
      await page.getByRole("option", { name: product.title, exact: true }).click();
    }
    for (const input of await page.locator('input[type="number"]').all()) await input.fill("1");
  } }));
    const id = otherPromotions.at(-1);
    buyGetPromotionId = id;
    const cart = await pricedCart(company.id, (await persisted("promotions", id)).code);
    assert.equal(Number(cart.discount_subtotal), Number(cart.items[0].unit_price));
  });
  await check("PROMOTION-05", async () => {
    const id = await createPromotion("Free shipping", `SHIP${suffix}`); otherPromotions.push(id);
    const cart = await cartFor(company.id);
    await store(`${cart.prefix}/${cart.id}/line-items`, "POST", { variant_id: fixture.variant_id, quantity: 2 }, "alice");
    const options = await store(`${cart.prefix}/${cart.id}/shipping-options`, "GET", undefined, "alice");
    const shippingId = fixture.shipping_option_id || options.shipping_options[0]?.id;
    assert.ok(shippingId, "A real paid shipping option is required");
    const added = await store(`${cart.prefix}/${cart.id}/shipping-methods`, "POST", { option_id: shippingId }, "alice");
    assert.ok(Number(added.cart.shipping_total) > 0, "Shipping must have a nonzero price before discount");
    const result = await store(`${cart.prefix}/${cart.id}/promotions`, "POST", { promo_codes: [(await persisted("promotions", id)).code] }, "alice");
    assert.equal(Number(result.cart.shipping_total), 0);
    assert.ok(Number(result.cart.shipping_discount_total) > 0);
  });
  await check("PROMOTION-06", async () => {
    requireId(promotionId, "Promotion");
    await goto(`promotions/${promotionId}/edit`);
    await page.locator('input[name="code"]').fill(`EDIT${suffix}`);
    await save();
    await page.reload();
    assert.equal((await persisted("promotions", promotionId)).code, `EDIT${suffix}`);
  });
  await check("PROMOTION-07", async () => {
    requireId(promotionId, "Promotion");
    await audience("promotions", promotionId);
    await page.getByRole("dialog").getByRole("button", { name: `Remove ${company.name}`, exact: true }).waitFor();
    await page.getByRole("dialog").getByRole("button", { name: `Remove ${group.name}`, exact: true }).waitFor();
    assert.ok((await page.getByRole("dialog").innerText()).includes(company.name));
    assert.ok((await page.getByRole("dialog").innerText()).includes(group.name));
    await commit(() => button("Save audience").click());
    await page.reload();
    await checkAudience("promotions", promotionId);
    const options = await admin("/admin/b2b/promotions/rule-attribute-options/rules");
    assert.ok(options.attributes.every((attribute) => attribute.value !== "customer.groups.id"));
    // Saving reopened native editors must issue legitimate ID updates, while
    // another promotion's or another rule type's IDs are rejected before writes.
    requireId(productPromotionId, "Product promotion");
    requireId(buyGetPromotionId, "Buy/get promotion");
    for (const [id, type] of [[productPromotionId, "target-rules"], [buyGetPromotionId, "target-rules"], [buyGetPromotionId, "buy-rules"]]) {
      const before = await persisted("promotions", id);
      await goto(`promotions/${id}/${type}/edit`);
      await page.getByRole("dialog").waitFor();
      await save();
      const after = await persisted("promotions", id);
      const key = type === "target-rules" ? "target_rules" : "buy_rules";
      const criteria = (rules) => rules.map((rule) => ({ id: rule.id, attribute: rule.attribute, operator: rule.operator, values: rule.values.map((value) => value.value).sort() }));
      assert.deepEqual(criteria(after.application_method[key]), criteria(before.application_method[key]));
      await checkAudience("promotions", id);
    }
    await goto(`promotions/${promotionId}/rules/edit`);
    await page.getByRole("dialog").waitFor();
    await button("Add condition").click();
    const ruleEditor = page.getByRole("dialog");
    await ruleEditor.locator('button[role="combobox"]').first().click();
    await page.getByRole("option", { name: "Region", exact: true }).click();
    await ruleEditor.locator('button[role="combobox"]').nth(1).click();
    await page.getByRole("option", { name: /In|Equal/, exact: true }).first().click();
    const region = (await admin(`/admin/regions/${fixture.region_id}`)).region;
    await ruleEditor.locator('input[role="combobox"]').fill(region.name);
    await page.getByRole("option", { name: region.name, exact: true }).click();
    await save();
    const regionRule = (await persisted("promotions", promotionId)).rules.find((rule) => rule.attribute === "region.id");
    assert.ok(regionRule?.id, "Native cart rule creation must persist alongside the audience");
    await goto(`promotions/${promotionId}/rules/edit`);
    await page.getByRole("dialog").waitFor();
    await save();
    assert.equal((await persisted("promotions", promotionId)).rules.find((rule) => rule.attribute === "region.id")?.id, regionRule.id);
    const source = await persisted("promotions", buyGetPromotionId);
    const sourceRules = [source.rules, source.application_method.target_rules, source.application_method.buy_rules].flat();
    assert.ok(sourceRules.length >= 3, "Real foreign rules from every native rule type are required");
    const personalId = fixture.legacy_personal_promotion_id;
    requireId(personalId, "Personal promotion fixture");
    const personalBefore = await admin(`/admin/promotions/${personalId}`);
    for (const [prefix, id] of [["/admin/b2b/promotions", promotionId], ["/admin/promotions", personalId]]) {
      for (const type of ["rules", "target-rules", "buy-rules"]) {
        for (const foreign of sourceRules) {
          for (const body of [{ update: [{ id: foreign.id, values: ["unauthorized"] }] }, { delete: [foreign.id] }]) {
            const rejected = await page.request.post(`${base}${prefix}/${id}/${type}/batch`, { data: body });
            assert.equal(rejected.status(), 400, `${prefix}/${type} must reject foreign rule IDs`);
          }
        }
      }
    }
    assert.deepEqual(await persisted("promotions", buyGetPromotionId), source);
    assert.deepEqual(await admin(`/admin/promotions/${personalId}`), personalBefore);
    await checkAudience("promotions", promotionId);
    const imported = fixture.shared_rule_fixture;
    assert.ok(imported, "Real imported shared rule fixture is required");
    const sharedBusinessBefore = await persisted("promotions", imported.business_promotion_id);
    const sharedPersonalBefore = await admin(`/admin/promotions/${imported.personal_promotion_id}`);
    requireId(imported.personal_cart_rule_id, "Unique native personal cart rule");
    for (const [prefix, id, ownCartRuleId] of [["/admin/b2b/promotions", promotionId, regionRule.id], ["/admin/promotions", imported.personal_promotion_id, imported.personal_cart_rule_id]]) {
      for (const type of ["TARGET-RULES", "Buy-Rules"]) {
        for (const suffix of ["", "/"]) {
          for (const body of [{ update: [{ id: ownCartRuleId, values: ["unauthorized"] }] }, { delete: [ownCartRuleId] }]) {
            const rejected = await page.request.post(`${base}${prefix}/${id}/${type}/batch${suffix}`, { data: body });
            assert.equal(rejected.status(), 400, "A case alias must not permit mutation of a unique cart rule through a target/buy endpoint");
          }
        }
      }
    }
    assert.equal((await persisted("promotions", promotionId)).rules.find((rule) => rule.id === regionRule.id)?.values[0]?.value, fixture.region_id);
    for (const [prefix, id] of [["/admin/b2b/promotions", imported.business_promotion_id], ["/admin/promotions", imported.personal_promotion_id]]) {
      for (const [type, ruleId] of Object.entries(imported.rules)) {
        for (const suffix of ["", "/"]) {
          for (const body of [{ update: [{ id: ruleId, values: ["unauthorized"] }] }, { delete: [ruleId] }]) {
            const rejected = await page.request.post(`${base}${prefix}/${id}/${type}/batch${suffix}`, { data: body });
            assert.equal(rejected.status(), 400, "Shared imported rules must not mutate through either owner or a slash alias");
          }
        }
      }
    }
    assert.deepEqual(await persisted("promotions", imported.business_promotion_id), sharedBusinessBefore);
    assert.deepEqual(await admin(`/admin/promotions/${imported.personal_promotion_id}`), sharedPersonalBefore);
    await goto(`promotions/${promotionId}/rules/edit`);
    await page.getByRole("dialog").waitFor();
    await button("Clear all").click();
    await save();
    assert.ok(!(await persisted("promotions", promotionId)).rules.some((rule) => rule.attribute === "region.id"));
    await checkAudience("promotions", promotionId);
    requireId(campaignId, "Campaign");
    for (const commerce_types of [["b2c", "b2c"], ["b2b", "b2c"]]) {
      const denied = await page.request.post(`${base}/admin/b2b/promotions/${promotionId}/audience`, {
        data: { company_ids: [], company_group_ids: [], commerce_types },
      });
      assert.ok([400, 404].includes(denied.status()), "A business campaign cannot retain a personal/shared promotion");
      await checkAudience("promotions", promotionId);
      assert.equal((await persisted("promotions", promotionId)).campaign?.id, campaignId);
    }
    const invalidCompany = await page.request.post(`${base}/admin/b2b/promotions/${promotionId}/audience`, {
      data: { company_ids: [company.id], company_group_ids: [], commerce_types: ["b2c", "b2c"] },
    });
    assert.equal(invalidCompany.status(), 400);
    await checkAudience("promotions", promotionId);
    requireId(fixture.legacy_shared_promotion_id, "Legacy shared promotion fixture");
    const added = await page.request.post(`${base}/admin/b2b/campaigns/${campaignId}/promotions`, { data: { add: [fixture.legacy_shared_promotion_id] } });
    assert.equal(added.status(), 400);
    const attached = await page.request.post(`${base}/admin/b2b/promotions/${fixture.legacy_shared_promotion_id}`, { data: { campaign_id: campaignId } });
    assert.equal(attached.status(), 400);
    assert.ok(!(await persisted("promotions", fixture.legacy_shared_promotion_id)).campaign?.id);
  });
  await check("PROMOTION-08", async () => {
    requireId(promotionId, "Promotion"); requireId(campaignId, "Campaign");
    await goto(`promotions/${promotionId}/add-to-campaign`);
    await page.getByRole("radio", { name: /Without Campaign/i }).click();
    await save();
    assert.ok(!(await persisted("promotions", promotionId)).campaign_id);
    await goto(`promotions/${promotionId}/add-to-campaign`);
    await page.getByRole("radio", { name: /Existing campaign/i }).click();
    await page.getByRole("combobox").fill(`Campaign ${suffix}`);
    await page.getByRole("option", { name: new RegExp(suffix, "i") }).click();
    await save();
    await page.reload();
    const promotion = await persisted("promotions", promotionId);
    assert.equal(promotion.campaign_id || promotion.campaign?.id, campaignId);
  });
  const metadata = async (family, id) => {
    requireId(id, family);
    await goto(`${family}/${id}/metadata/edit`);
    await page.locator('input[name="metadata.0.key"]').fill("merchant_note");
    await page.locator('input[name="metadata.0.value"]').fill(`Reviewed ${suffix}`);
    await save();
    await page.reload();
    assert.equal((await persisted(family, id)).metadata.merchant_note, `Reviewed ${suffix}`);
    await checkAudience(family, id);
  };
  await check("PRICING-06", () => metadata("price-lists", priceId));
  await check("PROMOTION-09", () => metadata("promotions", promotionId));
  await check("CAMPAIGN-02", async () => {
    requireId(campaignId, "Campaign");
    await goto(`campaigns/${campaignId}/edit`);
    await page.locator('input[name="name"]').fill(`Reviewed campaign ${suffix}`);
    const dateGroup = page.getByRole("group", { name: /Start date/i });
    await dateGroup.waitFor();
    const dates = dateGroup.getByRole("spinbutton");
    for (const segment of await dates.all()) await segment.press("ArrowDown");
    // Initial arrows fill the empty native date with today's placeholders;
    // the AM/PM segment can select noon. Move the populated year back once
    // so the campaign is already active regardless of the run's time of day.
    const year = dateGroup.getByRole("spinbutton", { name: /^year(?:,|$)/i });
    assert.equal(await year.count(), 1, "Start date must expose exactly one year segment");
    await year.press("ArrowDown");
    await save();
    await goto(`campaigns/${campaignId}/edit-budget`);
    await page.locator('input[name="limit"]').fill("81");
    const budgetSave = await save();
    assert.equal(Number((await budgetSave.json()).campaign.budget.limit), 81);
    await page.reload();
    const campaign = await persisted("campaigns", campaignId);
    assert.equal(campaign.name, `Reviewed campaign ${suffix}`);
    assert.equal(Number(campaign.budget.limit), 81);
    assert.ok(campaign.starts_at, "Merchant entered a campaign start date");
    assert.ok(new Date(campaign.starts_at).getTime() <= Date.now() - 24 * 60 * 60 * 1000,
      "Persisted campaign start date must be at least one full day in the past");
    // Use a dedicated UI-created envelope so exhaustion cannot disable the
    // campaign and promotion used by the remaining merchant journeys.
    const budgetName = `Single-use budget ${suffix}`;
    await goto("campaigns/create");
    await page.locator('input[name="name"]').fill(budgetName);
    await page.locator('input[name="campaign_identifier"]').fill(`single-use-${suffix}`);
    await page.locator('input[name="budget.limit"]').fill("1");
    const { campaign: budgetCampaign } = await captureSave("campaigns", () => button("Create").click());
    const budgetPromotionId = await createPromotion("Percentage off order", `BUDGET${suffix}`, { campaign: true, campaignName: budgetName });
    const budgetPromotion = await persisted("promotions", budgetPromotionId);
    assert.equal(budgetPromotion.campaign?.id, budgetCampaign.id);
    const personal = await pricedCart(undefined, budgetPromotion.code);
    assert.equal(Number(personal.discount_subtotal), 0);
    const personalOrder = await completeManualCart(personal);
    assert.equal(Number(personalOrder.discount_total), 0);
    const afterPersonal = Number((await persisted("campaigns", budgetCampaign.id)).budget.used);
    assert.equal(afterPersonal, 0, "A personal checkout must never consume the business campaign");
    const first = await pricedCart(company.id, budgetPromotion.code);
    assert.ok(Number(first.discount_subtotal) > 0);
    const firstOrder = await completeManualCart(first, company.id);
    assert.ok(Number(firstOrder.discount_total) > 0);
    let used = Number((await persisted("campaigns", budgetCampaign.id)).budget.used);
    for (let attempt = 0; used !== 1 && attempt < 30; attempt++) {
      await page.waitForTimeout(100);
      used = Number((await persisted("campaigns", budgetCampaign.id)).budget.used);
    }
    assert.equal(used, 1, "A real company completion must register native campaign usage");
    const second = await pricedCart(company.id, budgetPromotion.code, true);
    assert.equal(Number(second.discount_subtotal), 0, "The exhausted budget cannot discount a second cart");
    const secondOrder = await completeManualCart(second, company.id);
    assert.equal(Number(secondOrder.discount_total), 0);
    const afterSecond = Number((await persisted("campaigns", budgetCampaign.id)).budget.used);
    assert.equal(afterSecond, 1);
    await goto(`campaigns/${budgetCampaign.id}`);
    await page.reload();
    for (const name of ["Budget used", "Budget limit"]) {
      const heading = page.getByRole("heading", { name, exact: true });
      const card = heading.locator('xpath=ancestor::div[contains(@class,"shadow-elevation-card-rest")][1]');
      await card.getByText("1", { exact: true }).waitFor();
    }
    fixture.ui_boundary ??= {};
    fixture.ui_boundary.campaign_budget = { campaign_id: budgetCampaign.id, promotion_id: budgetPromotionId,
      personal_order_id: personalOrder.id, first_company_order_id: firstOrder.id, second_company_order_id: secondOrder.id,
      used_after_personal: afterPersonal, used_after_first_company: used, used_after_second_company: afterSecond,
    };
  });
  await check("CAMPAIGN-03", async () => {
    requireId(campaignId, "Campaign");
    const protectedBudget = (await persisted("campaigns", campaignId)).budget;
    const candidateId = otherPromotions[0]; requireId(candidateId, "Amount promotion");
    const promotion = await persisted("promotions", candidateId);
    await goto(`campaigns/${campaignId}/add-promotions`);
    await page.getByRole("row").filter({ hasText: promotion.code }).getByRole("checkbox").check();
    await save();
    await page.reload();
    const result = await persisted("promotions", candidateId);
    assert.equal(result.campaign_id || result.campaign?.id, campaignId);
    // Remove through the promotion's native campaign association form.
    await goto(`promotions/${candidateId}/add-to-campaign`);
    await page.getByRole("radio", { name: /Without Campaign/i }).click();
    await save();
    assert.ok(!(await persisted("promotions", candidateId)).campaign_id);
    await checkAudience("promotions", candidateId);
    // Direct HTTP is necessary for this negative boundary: the UI never offers
    // a promotion owned by another campaign as a removable member.
    await goto("campaigns/create");
    await page.locator('input[name="name"]').fill(`Protected sibling ${suffix}`);
    await page.locator('input[name="campaign_identifier"]').fill(`sibling-${suffix}`);
    await page.locator('input[name="budget.limit"]').fill("31");
    const { campaign: sibling } = await captureSave("campaigns", () => button("Create").click());
    const refused = await page.request.post(`${base}/admin/b2b/campaigns/${sibling.id}/promotions`, { data: { remove: [promotionId] } });
    assert.equal(refused.status(), 400);
    const unchanged = await persisted("promotions", promotionId);
    assert.equal(unchanged.campaign_id || unchanged.campaign?.id, campaignId);
    assert.deepEqual((await persisted("campaigns", campaignId)).budget, protectedBudget);
    assert.equal(Number((await persisted("campaigns", sibling.id)).budget.limit), 31);
  });
  await check("CAMPAIGN-04", async () => {
    requireId(campaignId, "Campaign"); requireId(promotionId, "Promotion");
    await goto(`campaigns/${campaignId}`);
    await page.getByText("Company eligibility is configured on each promotion in this campaign. The campaign controls the shared budget and dates.", { exact: true }).waitFor();
    await checkAudience("promotions", promotionId);
    const nativeCampaigns = await admin("/admin/campaigns");
    assert.ok(!nativeCampaigns.campaigns.some((campaign) => campaign.id === campaignId));
    for (const path of [
      `/admin/promotions/${promotionId}?fields=${encodeURIComponent("+campaign.promotions.code")}`,
      `/admin/b2b/promotions/${promotionId}?fields=${encodeURIComponent("+campaign.*promotions.code")}`,
      `/admin/campaigns/${campaignId}?fields=${encodeURIComponent("+promotions.campaign.promotions.code")}`,
      `/admin/b2b/campaigns/${campaignId}?fields=${encodeURIComponent("+promotions.rules.promotions.code")}`,
    ]) {
      const denied = await page.request.get(`${base}${path}`);
      assert.equal(denied.status(), 400, "Recursive cross-offer relations must be refused before querying");
    }
    const currentBudget = (await persisted("campaigns", campaignId)).budget;
    const directBudget = await admin(`/admin/b2b/promotions/${promotionId}?fields=campaign.budget.limit`);
    assert.equal(Number(directBudget.promotion.campaign.budget.limit), Number(currentBudget.limit));
    const directPromotions = await admin(`/admin/b2b/campaigns/${campaignId}?fields=promotions.code,promotions.application_method.type`);
    assert.ok(directPromotions.campaign.promotions.some((promotion) => promotion.code === `EDIT${suffix}`));
    requireId(fixture.legacy_business_promotion_id, "Legacy mixed-campaign business promotion fixture");
    requireId(fixture.legacy_mixed_campaign_id, "Legacy mixed campaign fixture");
    const legacyCampaignBefore = (await admin(`/admin/campaigns/${fixture.legacy_mixed_campaign_id}`)).campaign;
    const unavailableBudget = await admin(`/admin/b2b/promotions/${fixture.legacy_business_promotion_id}?fields=campaign.budget.limit`);
    assert.equal(unavailableBudget.promotion.campaign?.budget, undefined);
    await goto(`promotions/${fixture.legacy_business_promotion_id}`);
    await page.getByText("This legacy campaign belongs to another purchase context. Choose a campaign from this context, or detach the promotion before changing its availability.", { exact: true }).first().waitFor();
    const campaignHeading = page.getByRole("heading", { name: "Campaign", exact: true });
    await campaignHeading.locator("..").locator('button[aria-haspopup="menu"]').click();
    assert.equal(await page.getByRole("menuitem", { name: "Go to campaign", exact: true }).count(), 0);
    await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
    await page.getByText("The current campaign is unavailable in this purchase context. Choose an available campaign or proceed without one.", { exact: true }).waitFor();
    await page.getByRole("radio", { name: /Without Campaign/i }).click();
    await save();
    await page.reload();
    assert.ok(!(await persisted("promotions", fixture.legacy_business_promotion_id)).campaign?.id);
    const legacyCampaignAfter = (await admin(`/admin/campaigns/${fixture.legacy_mixed_campaign_id}`)).campaign;
    assert.deepEqual(legacyCampaignAfter.budget, legacyCampaignBefore.budget);
    assert.equal((await admin(`/admin/promotions/${fixture.legacy_personal_promotion_id}`)).promotion.campaign?.id, fixture.legacy_mixed_campaign_id);
  });

  async function store(path, method, body, customer) {
    const response = await page.request.fetch(`${base}${path}`, {
      method,
      headers: { "x-publishable-api-key": fixture.publishable_key,
        Authorization: `Bearer ${fixture.customer_tokens[customer]}` },
      ...(body === undefined ? {} : { data: body }),
    });
    assert.ok(response.ok(), `Store ${method} ${path}: ${response.status()}`);
    return response.json();
  };
  async function cartFor(companyId, customer = "alice") {
    const prefix = companyId ? `/store/b2b/companies/${companyId}/carts` : "/store/carts";
    const result = await store(prefix, "POST", { region_id: fixture.region_id, sales_channel_id: fixture.sales_channel_id }, customer);
    const id = result.cart.id;
    return { id, prefix, customer };
  };
  async function pricedCart(companyId, code, allowRejectedPromotion = false) {
    const cart = await cartFor(companyId);
    await store(`${cart.prefix}/${cart.id}/line-items`, "POST", { variant_id: fixture.variant_id, quantity: 2 }, cart.customer);
    if (code) {
      const applied = await page.request.post(`${base}${cart.prefix}/${cart.id}/promotions`, {
        headers: { "x-publishable-api-key": fixture.publishable_key, Authorization: `Bearer ${fixture.customer_tokens[cart.customer]}` },
        data: { promo_codes: [code] },
      });
      assert.ok(applied.ok() || ((companyId !== company.id || allowRejectedPromotion) && [400, 404].includes(applied.status())), `Promotion application status ${applied.status()}`);
    }
    const result = await store(`${cart.prefix}/${cart.id}`, "GET", undefined, cart.customer);
    return result.cart;
  };
  async function completeManualCart(cart, companyId) {
    const prefix = companyId ? `/store/b2b/companies/${companyId}/carts` : "/store/carts";
    const address = fixture.shipping_address;
    assert.ok(address?.phone && fixture.payment_provider_id, "Manual checkout fixture and delivery contact are required");
    await store(`${prefix}/${cart.id}`, "POST", companyId
      ? { email: fixture.alice.email, shipping_address: { phone: address.phone } }
      : { email: fixture.alice.email, shipping_address: address, billing_address: address }, "alice");
    await store(`${prefix}/${cart.id}/shipping-methods`, "POST", { option_id: fixture.shipping_option_id }, "alice");
    if (companyId) {
      await store(`${prefix}/${cart.id}/payment-sessions`, "POST", { provider_id: fixture.payment_provider_id }, "alice");
    } else {
      const { payment_collection } = await store("/store/payment-collections", "POST", { cart_id: cart.id }, "alice");
      await store(`/store/payment-collections/${payment_collection.id}/payment-sessions`, "POST", { provider_id: fixture.payment_provider_id }, "alice");
    }
    const completed = await store(`${prefix}/${cart.id}/complete`, "POST", {}, "alice");
    assert.ok(completed.order?.id, "Completion must return a persisted native order");
    const order = await admin(`/admin/${companyId ? "b2b/" : ""}orders/${completed.order.id}`);
    assert.equal(order.order.id, completed.order.id);
    return order.order;
  }
  await check("PRICING-08", async () => {
    requireId(priceId, "Price list"); requireId(saleId, "Sale price list");
    // Isolate the override under test through the merchant's native status control.
    await draftSaleList();
    const eligible = await pricedCart(company.id);
    const outsider = await pricedCart(fixture.company_ids.B);
    const personal = await pricedCart();
    assert.equal(Number(eligible.items[0].unit_price), 73);
    assert.equal(Number(outsider.items[0].unit_price), 65);
    assert.equal(Number(personal.items[0].unit_price), 100);
    // Prove group eligibility independently of the direct Company criterion.
    await audience("price-lists", priceId);
    await page.getByRole("button", { name: `Remove ${company.name}`, exact: true }).click();
    await commit(() => button("Save audience").click());
    const groupOnly = await admin(`/admin/b2b/price-lists/${priceId}/audience`);
    assert.deepEqual(groupOnly.company_ids, []);
    assert.deepEqual(groupOnly.company_group_ids, [group.id]);
    const before = Number((await pricedCart(company.id)).items[0].unit_price);
    await goto(`company-groups/${group.id}`);
    await page.getByRole("row").filter({ hasText: company.name }).getByRole("button", { name: "Remove", exact: true }).click();
    await commit(() => page.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }).click(), "DELETE");
    await store(`/store/b2b/companies/${company.id}/carts/${eligible.id}/line-items/${eligible.items[0].id}`, "POST", { quantity: 3 }, "alice");
    const refreshed = await store(`/store/b2b/companies/${company.id}/carts/${eligible.id}`, "GET", undefined, "alice");
    const after = Number(refreshed.cart.items[0].unit_price);
    assert.equal(before, 73); assert.equal(after, 80);
    fixture.ui_boundary ??= {};
    fixture.ui_boundary.group_repricing = { before, after, refreshed: before !== after, group_id: group.id };
    // Restore via the real merchant control for the following discount journeys.
    await button("Add companies").click();
    await select("Companies", company.name);
    await commit(() => button("Add selected companies").click());
    assert.equal(Number((await pricedCart(company.id)).items[0].unit_price), 73);
    await audience("price-lists", priceId);
    await select("Companies", company.name);
    await commit(() => button("Save audience").click());
    await checkAudience("price-lists", priceId);
  });
  await check("PROMOTION-11", async () => {
    requireId(promotionId, "Promotion");
    const code = (await persisted("promotions", promotionId)).code;
    const eligible = await pricedCart(company.id, code);
    const outsider = await pricedCart(fixture.company_ids.B, code);
    const personal = await pricedCart(undefined, code);
    assert.ok(Number(eligible.discount_total) > 0);
    assert.equal(Number(outsider.discount_total), 0);
    assert.equal(Number(personal.discount_total), 0);
  });
  await check("PRICING-05", async () => {
    requireId(priceId, "Price list");
    await goto(`price-lists/${priceId}/products/edit`);
    const amount = page.locator(`input[name="products.${fixture.product_id}.variants.${fixture.variant_id}.currency_prices.eur.0.amount"]`);
    await amount.fill("71"); await amount.press("Tab"); await save();
    await page.reload();
    assert.ok((await admin(`/admin/b2b/price-lists/${priceId}/prices`)).prices.some((price) => Number(price.amount) === 71));
    await goto(`price-lists/${priceId}`);
    const row = page.getByRole("row").filter({ hasText: product.title });
    await row.locator('button[aria-haspopup="menu"]').click();
    await page.getByRole("menuitem", { name: "Remove", exact: true }).click();
    const [removed] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === `/admin/b2b/price-lists/${priceId}/products`),
      Promise.resolve().then(() => page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click()),
    ]);
    assert.ok(removed.ok(), `Remove priced product: ${removed.status()}`);
    await row.waitFor({ state: "detached" });
    assert.equal((await admin(`/admin/b2b/price-lists/${priceId}/prices`)).prices.length, 0);
    await goto(`price-lists/${priceId}/products/add`);
    await page.getByRole("row").filter({ hasText: product.title }).getByRole("checkbox").check();
    await button("Continue").click();
    await page.locator(`input[name="products.${fixture.product_id}.variants.${fixture.variant_id}.currency_prices.eur.0.amount"]`).fill("72");
    await save();
    assert.ok((await admin(`/admin/b2b/price-lists/${priceId}/prices`)).prices.some((price) => Number(price.amount) === 72));
    assert.equal((await admin(`/admin/products/${fixture.product_id}`)).product.id, fixture.product_id);
  });
  async function draftSaleList() {
    requireId(saleId, "Sale price list");
    if ((await persisted("price-lists", saleId)).status !== "draft") {
      await goto(`price-lists/${saleId}/edit`);
      const status = page.getByRole("dialog").getByRole("combobox");
      await status.waitFor();
      assert.equal(await status.count(), 1, "The native general editor has one status selector");
      await status.click();
      await page.getByRole("option", { name: "Draft", exact: true }).click();
      await save();
    }
    assert.equal((await persisted("price-lists", saleId)).status, "draft");
  }
  const deleteGeneral = async (family, id) => {
    requireId(id, family);
    await goto(`${family}/${id}`);
    const entity = await persisted(family, id);
    const heading = page.getByRole("heading", { name: entity.title || entity.code || entity.name, exact: true });
    await heading.waitFor({ state: "visible" });
    const actions = heading.locator('xpath=ancestor::div[.//button[@aria-haspopup="menu"]][1]').locator('button[aria-haspopup="menu"]');
    await actions.first().waitFor({ state: "visible" });
    assert.equal(await actions.count(), 1, "The nearest native heading container must have exactly one action menu");
    await actions.click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.waitFor({ state: "visible" });
    const verification = dialog.locator('input#verificationText');
    if (await verification.count()) {
      assert.equal(await verification.count(), 1);
      assert.equal(typeof entity.code, "string", "A native verification prompt requires the actual promotion code");
      await verification.fill(entity.code);
    }
    const confirm = dialog.getByRole("button", { name: "Delete", exact: true, disabled: false });
    await confirm.waitFor({ state: "visible" });
    await commit(() => confirm.click(), "DELETE");
    await page.waitForURL((url) => url.pathname.replace(/\/$/, "") === `/app/b2b/${family}`);
    const title = { campaigns: "Campaigns", promotions: "Promotions", "price-lists": "Price Lists" }[family];
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    const response = await page.request.get(`${base}/admin/b2b/${family}/${id}`);
    assert.equal(response.status(), 404);
    return { id, read_status: response.status(), exited_detail: true };
  };
  await check("PROMOTION-10", async () => {
    const deletion = await deleteGeneral("promotions", promotionId);
    assert.equal((await admin(`/admin/b2b/company-groups/${group.id}`)).company_group.id, group.id);
    assert.equal((await persisted("campaigns", campaignId)).id, campaignId);
    return { expected_deleted_resource: promotionId, deletion };
  });
  await check("PRICING-07", async () => {
    // This independent cleanup still runs if PRICING-08 failed before it could
    // deactivate the test sale. Following cart journeys retain their seed prices.
    if (saleId) await draftSaleList();
    const deletion = await deleteGeneral("price-lists", priceId);
    assert.equal((await admin(`/admin/products/${fixture.product_id}`)).product.id, fixture.product_id);
    return { expected_deleted_resource: priceId, deletion };
  });
  await check("CAMPAIGN-05", async () => {
    const deletion = await deleteGeneral("campaigns", campaignId);
    assert.equal((await admin(`/admin/b2b/company-groups/${group.id}`)).company_group.id, group.id);
    return { expected_deleted_resource: campaignId, deletion };
  });
}
