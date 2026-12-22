import { test } from "node:test";
import assert from "node:assert/strict";
import {
  companyDraftCreateSchema,
  createCompanyDraft,
  validateCompanyDraftSalesChannel,
  companyDraftDetailQueryConfig,
  companyDraftUpdateSchema,
  companyDraftOperation,
  requireCompanyDraft,
  companyDraftOrderMiddlewares,
  validateCompanyDraftConversion,
} from "../src/lib/drafts";
import { prepareCompanyDraftInput } from "../src/workflows/company-draft";

test("Company draft conversion refuses a personal draft before reading native order data", async () => {
  await assert.rejects(
    validateCompanyDraftConversion(
      {
        resolve: (name: string) => {
          assert.equal(name, "b2b_core");
          return { listOrderContexts: async () => [] };
        },
      } as any,
      "personal",
    ),
    /Company draft order not found/,
  );
});

test("Company draft conversion requires the order email, receiving phone and an active Company", async () => {
  const draft = {
    id: "draft",
    is_draft_order: true,
    email: "orders@example.test",
    currency_code: "eur",
    shipping_address: { phone: "+3312345" },
  };
  const container = (
    overrides = {},
    company = { status: "active", currency_code: "eur" },
  ) =>
    ({
      resolve: (name: string) =>
        name === "b2b_core"
          ? {
              listOrderContexts: async () => [{ id: "ctx", company_id: "A" }],
              retrieveCompany: async () => company,
            }
          : { graph: async () => ({ data: [{ ...draft, ...overrides }] }) },
    }) as any;
  await validateCompanyDraftConversion(container(), "draft");
  await assert.rejects(
    validateCompanyDraftConversion(container({ email: "" }), "draft"),
    /email/i,
  );
  await assert.rejects(
    validateCompanyDraftConversion(
      container({ shipping_address: { phone: "" } }),
      "draft",
    ),
    /phone/i,
  );
  await assert.rejects(
    validateCompanyDraftConversion(
      container({}, { status: "suspended", currency_code: "eur" }),
      "draft",
    ),
    /Company/i,
  );
});

function scope({
  attributed = true,
  draft = true,
  company = "A",
  active = true,
  currency = "eur",
} = {}) {
  const context = {
    id: "ctx-original",
    company_id: company,
    order_id: "order-draft",
    customer_id: null,
    snapshot: { company: { id: company } },
  };
  const addresses = {
    billing: { id: "bill", country_code: "fr", address_1: "1 Billing Road" },
    shipping: { id: "ship", country_code: "fr", address_1: "2 Shipping Road" },
  };
  return {
    hasRegistration: () => false,
    resolve: (name: string) =>
      name === "b2b_core"
        ? {
            listOrderContexts: async (filters: any) =>
              attributed &&
              (!filters.company_id || filters.company_id === company)
                ? [context]
                : [],
            retrieveCompany: async () => ({
              id: company,
              status: active ? "active" : "suspended",
              currency_code: currency,
            }),
            listCompanyAddresses: async (filters: any) =>
              filters.kind === "billing"
                ? [addresses.billing]
                : !filters.id || filters.id === "ship"
                  ? [addresses.shipping]
                  : [],
          }
        : name === "region"
          ? {
              retrieveRegion: async () => ({ id: "reg", currency_code: "eur" }),
            }
          : {
              graph: async () => ({
                data: [
                  {
                    id: "order-draft",
                    is_draft_order: draft,
                    metadata: { b2b_context: { company_id: "forged" } },
                  },
                ],
              }),
            },
  } as any;
}

test("draft capability uses authoritative OrderContext and rejects forged metadata/personal and converted orders", async () => {
  const binding = await requireCompanyDraft(scope(), "order-draft", "A");
  assert.equal(binding.id, "ctx-original");
  for (const container of [
    scope({ attributed: false }),
    scope({ draft: false }),
  ])
    await assert.rejects(
      requireCompanyDraft(container, "order-draft"),
      /Company draft order not found/,
    );
  await assert.rejects(
    requireCompanyDraft(scope(), "order-draft", "B"),
    /Company draft order not found/,
  );
});
test("every delegated native action checks B2B attribution before invoking Medusa", async () => {
  let calls = 0;
  const handler = companyDraftOperation(async () => {
    calls++;
  });
  await assert.rejects(
    handler(
      {
        scope: scope({ attributed: false }),
        params: { id: "personal" },
        query: {},
      } as any,
      {} as any,
    ),
  );
  assert.equal(calls, 0);
  await handler(
    { scope: scope(), method:"GET", params: { id: "order-draft" }, query: {} } as any,
    {} as any,
  );
  assert.equal(calls, 1);
});
test("Company draft contracts reject caller identity, arbitrary addresses and attribution overrides", () => {
  const valid = { company_id: "A", customer_id: "buyer", region_id: "reg", sales_channel_id: "sc" };
  assert.equal(companyDraftCreateSchema.safeParse(valid).success, true);
  assert.equal(
    companyDraftCreateSchema.safeParse({
      ...valid,
      email: "buyer@example.test",
      shipping_phone: "+33123",
    }).success,
    true,
  );
  for (const forged of [
    { metadata: { b2b_context: { company_id: "B" } } },
    { additional_data: { b2b: {} } },
    { shipping_address: { address_1: "outside" } },
    { currency_code: "usd" },
    { status: "pending" },
  ])
    assert.equal(
      companyDraftCreateSchema.safeParse({ ...valid, ...forged }).success,
      false,
    );
  assert.equal(
    companyDraftCreateSchema.safeParse({
      ...valid,
      items: [{ title: "Merchant custom line", unit_price: 17, quantity: 1 }],
    }).success,
    true,
  );
  assert.equal(
    companyDraftUpdateSchema.safeParse({
      shipping_address_id: "ship",
      locale: "fr-FR",
      metadata: { internal_reference: "draft-42" },
    }).success,
    true,
  );
  for (const forged of [
    { company_id: "B" },
    { customer_id: "someone" },
    { metadata: "unsupported" },
    { shipping_address: {} },
    { billing_address: {} },
    { sales_channel_id: "" },
    { sales_channel_id: null },
  ])
    assert.equal(companyDraftUpdateSchema.safeParse(forged).success, false);
});
test("merchant draft prepares native DRAFT, no Customer and Company addresses with trusted pricing context", async () => {
  const input = {
    company_id: "A",
    region_id: "reg",
    sales_channel_id: "sc",
    actor_id: "user",
    origin: "admin" as const,
  };
  const prepared = await prepareCompanyDraftInput(scope(), input);
  const deferred = await prepareCompanyDraftInput(scope(), {...input, shipping_address_id:null});
  assert.equal(deferred.shipping_address, undefined);
  assert.equal(deferred.billing_address.address_1, "1 Billing Road");
  assert.equal(prepared.status, "draft");
  assert.equal(prepared.is_draft_order, true);
  assert.deepEqual(prepared.items, []);
  assert.equal(prepared.customer_id, undefined);
  assert.equal(prepared.additional_data.b2b.company_id, "A");
  assert.equal(prepared.additional_data.b2b.sales_channel_id, "sc");
  assert.equal(prepared.additional_data.b2b.actor_id, "user");
  assert.equal(prepared.billing_address.address_1, "1 Billing Road");
  assert.equal(prepared.shipping_address.address_1, "2 Shipping Road");
  await assert.rejects(
    prepareCompanyDraftInput(scope({ active: false }), input),
    /active/,
  );
  await assert.rejects(
    prepareCompanyDraftInput(scope({ currency: "usd" }), input),
    /currency/,
  );
  await assert.rejects(
    prepareCompanyDraftInput(scope(), {
      ...input,
      shipping_address_id: "other-company-address",
    }),
    /addresses are required/,
  );
});
test("native edit validators are remapped including price, promotion and shipping edit payloads", () => {
  const matchers = companyDraftOrderMiddlewares.map((route) => route.matcher);
  for (const suffix of [
    "edit/items",
    "edit/items/item/:item_id",
    "edit/items/:action_id",
    "edit/promotions",
    "edit/shipping-methods",
    "edit/shipping-methods/:action_id",
    "convert-to-order",
  ])
    assert.ok(
      matchers.includes(`/admin/b2b/draft-orders/:id/${suffix}`),
      suffix,
    );
  assert.ok(
    matchers.every((matcher) =>
      String(matcher).startsWith("/admin/b2b/draft-orders"),
    ),
  );
});

// Defaults pass through the same native API field parser used by both direct reads and HTTP middleware.
test("Company draft native detail projection includes persisted addresses and totals", async () => {
  const { prepareRetrieveQuery } = await import("@medusajs/framework/http");
  const { remoteQueryConfig } = await prepareRetrieveQuery(
    {},
    companyDraftDetailQueryConfig,
  );
  assert.ok(remoteQueryConfig.fields.includes("shipping_address.*"));
  assert.ok(remoteQueryConfig.fields.includes("billing_address.*"));
  assert.ok(remoteQueryConfig.fields.includes("items.*"));
  assert.ok(remoteQueryConfig.fields.includes("discount_total"));
  assert.ok(remoteQueryConfig.fields.includes("shipping_total"));
  assert.ok(!remoteQueryConfig.fields.some((field) => field.startsWith("*")));
});

test("merchant draft contact stays out of native Customer discovery", async () => {
  const result = await prepareCompanyDraftInput(scope(), {
    company_id: "A",
    region_id: "reg",
    sales_channel_id: "sc",
    email: "receiving@company.test",
  });
  assert.equal(result.email, "");
  assert.equal(
    result.additional_data.b2b.contact_email,
    "receiving@company.test",
  );
});

test("Company draft accepts the native sales channel payload and rejects missing or disabled channels",async()=>{
  assert.deepEqual(companyDraftUpdateSchema.parse({sales_channel_id:"channel"}),{sales_channel_id:"channel"})
  for(const rows of [[{id:"channel",is_disabled:false}],[],[{id:"channel",is_disabled:true}],[{id:"other",is_disabled:false}]]){
    const scope = {
      resolve: () => ({
        graph: async (input: any) => {
          assert.deepEqual(input, { entity: "sales_channel", fields: ["id", "is_disabled"], filters: { id: "channel" } });
          return { data: rows };
        },
      }),
    } as any;
    if(rows.length===1&&rows[0].id==="channel"&&!rows[0].is_disabled)await validateCompanyDraftSalesChannel(scope,"channel")
    else await assert.rejects(validateCompanyDraftSalesChannel(scope,"channel"),/active sales channel/)
  }
})

test("public Company draft creation rejects missing or empty Buyer before starting any workflow", async () => {
  for (const customerId of [undefined, ""]) {
    const input = { company_id: "A", region_id: "reg", sales_channel_id: "sc", email: "contact@example.test", ...(customerId === undefined ? {} : { customer_id: customerId }) };
    assert.equal(companyDraftCreateSchema.safeParse(input).success, false);
    let resolutions = 0;
    await assert.rejects(createCompanyDraft({ body: input, scope: { resolve: () => { resolutions++; throw new Error("must reject before native/workflow services"); } } } as any, {} as any), /customer_id/);
    assert.equal(resolutions, 0);
  }
});

test("new public Draft Buyers must be existing active members of the selected Company, including Guests", async () => {
  for (const mode of ["guest", "registered", "missing", "non-buyer", "inactive", "wrong-company"] as const) {
    const base = scope();
    const customer = { id: "buyer", has_account: mode === "registered", email: "buyer@example.test" };
    const input = { company_id: "A", customer_id: "buyer", email: "billing@example.test", region_id: "reg", sales_channel_id: "sc" };
    const service = base.resolve("b2b_core");
    const filtersSeen: Record<string, unknown>[] = [];
    service.listBuyers = async (filters: Record<string, unknown>) => {
      filtersSeen.push(filters);
      if (mode === "non-buyer") return [];
      const membership = { company_id: mode === "wrong-company" ? "B" : "A", customer_id: "buyer", active: mode !== "inactive" };
      return Object.entries(filters).every(([key, value]) => membership[key as keyof typeof membership] === value) ? [membership] : [];
    };
    const container = { ...base, resolve: (name: string) => name === "b2b_core" ? service : name === "customer" ? { retrieveCustomer: async () => {
      if (mode === "missing") throw new Error("Customer not found");
      return customer;
    } } : base.resolve(name) } as any;
    if (mode === "guest" || mode === "registered") {
      const prepared = await prepareCompanyDraftInput(container, input);
      assert.equal(prepared.customer_id, "buyer");
      assert.equal(prepared.additional_data.b2b.customer_id, "buyer");
      assert.equal(prepared.additional_data.b2b.contact_email, "billing@example.test", "transaction email stays independently editable");
    } else await assert.rejects(prepareCompanyDraftInput(container, input), /Company access|Customer not found/);
    if (mode !== "missing") assert.deepEqual(filtersSeen, [{ company_id: "A", customer_id: "buyer", active: true }]);
  }
});
