import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authorizeCompanyCatalog,
  setCompanyCatalogPricing,
  companyCatalogMiddlewares,
  listCompanyProducts,
  retrieveCompanyProduct,
  listCompanyVariants,
  retrieveCompanyVariant,
} from "../src/lib/company-catalog";
import { GET as nativeProducts } from "@medusajs/medusa/api/store/products/route";
import { GET as nativeVariants } from "@medusajs/medusa/api/store/product-variants/route";
import { storeProductRoutesMiddlewares } from "@medusajs/medusa/api/store/products/middlewares";
import { storeProductVariantRoutesMiddlewares } from "@medusajs/medusa/api/store/product-variants/middlewares";

function fixture() {
  const service = {
    retrieveCompany: async () => ({
      id: "co_A",
      status: "active",
      currency_code: "eur",
    }),
    listBuyers: async () => [
      { company_id: "co_A", customer_id: "alice", active: true, role: "member" },
    ],
    getCompanyGroupIds: async () => ["group_A"],
  };
  const req = {
    params: { company_id: "co_A", product_id: "prod_A" },
    query: { region_id: "reg_eur" } as any,
    auth_context: { actor_id: "alice" },
    publishable_key_context: { sales_channel_ids: ["sc_A"] },
    originalUrl: "/store/b2b/companies/co_A/products/prod_A",
    scope: {
      resolve: (name: string) =>
        name === "b2b_core"
          ? service
          : name === "customer"
            ? { retrieveCustomer: async () => ({ id: "alice" }) }
            : { retrieveRegion: async () => ({ currency_code: "eur" }) },
    },
    pricingContext: {
      currency_code: "eur",
      region_id: "reg_eur",
      customer: { id: "alice", groups: [{ id: "personal_vip" }] },
    },
  } as any;
  return { req, service, res: { setHeader() {} } as any };
}
test("catalog lists preserve native controllers and all routes preserve ordered middleware chains", () => {
  assert.equal(listCompanyProducts, nativeProducts);
  assert.equal(listCompanyVariants, nativeVariants);
  const native = [
    ...storeProductRoutesMiddlewares,
    ...storeProductVariantRoutesMiddlewares,
  ];
  companyCatalogMiddlewares.forEach((route, index) => {
    assert.match(
      String(route.matcher),
      /^\/store\/b2b\/companies\/:company_id\//,
    );
    assert.deepEqual(
      route.middlewares?.slice(2, -1),
      native[index].middlewares,
    );
    assert.equal(route.middlewares?.[1], authorizeCompanyCatalog);
    assert.equal(route.middlewares?.at(-1), setCompanyCatalogPricing);
  });
});
test("detail adapters reapply the URL resource ID after Express replaces middleware params", async () => {
  for (const [handler, param, entity] of [
    [retrieveCompanyProduct, "product_id", "product"],
    [retrieveCompanyVariant, "variant_id", "variant"],
  ] as const) {
    const { req, res } = fixture();
    await authorizeCompanyCatalog(req, res, () => {});
    // A later Express router layer replaces req.params, removing the earlier alias.
    req.params = { company_id: "co_A", [param]: "requested_resource" };
    req.filterableFields = { id: "client_query_id", status: "published" };
    req.queryConfig = { fields: ["id"] };
    req.pricingContext = undefined;
    const calls: any[] = [];
    req.scope = {
      resolve: () => ({
        graph: async (input: any) => {
          calls.push(input);
          return { data: [{ id: input.filters.id }] };
        },
      }),
    };
    let response: any;
    res.json = (value: any) => {
      response = value;
    };
    await handler(req, res);
    assert.equal(calls[0].entity, entity);
    assert.equal(calls[0].filters.id, "requested_resource");
    assert.equal(response[entity].id, "requested_resource");
    assert.equal(req.params.id, "requested_resource");
  }
});
test("trusted context replaces only personal audiences and aliases IDs without URL or scope changes", async () => {
  const { req, res } = fixture();
  const scope = req.scope;
  req.pricingContext.company_audience = ["company:forged", "group:forged"];
  await authorizeCompanyCatalog(req, res, () => {});
  await setCompanyCatalogPricing(req, res, () => {});
  assert.equal(req.params.id, "prod_A");
  assert.equal(req.scope, scope);
  assert.equal(req.originalUrl, "/store/b2b/companies/co_A/products/prod_A");
  assert.deepEqual(req.pricingContext.customer, { id: "alice", groups: [] });
  assert.equal(req.pricingContext.company_id, "co_A");
  assert.deepEqual(req.pricingContext.company_group_ids, ["group_A"]);
  assert.deepEqual(req.pricingContext.company_audience, ["company:co_A", "group:group_A"]);
  assert.equal(req.pricingContext.sales_channel_id, "sc_A");
});
test("catalog denies revoked Buyers and ambiguous or untrusted channel selections", async () => {
  const { req, res, service } = fixture();
  service.listBuyers = async () => [];
  await assert.rejects(
    authorizeCompanyCatalog(req, res, () => {}),
    /Company access/,
  );
  service.listBuyers = async () => [
    { company_id: "co_A", customer_id: "alice", active: true, role: "member" },
  ];
  req.publishable_key_context.sales_channel_ids.push("sc_B");
  await assert.rejects(
    authorizeCompanyCatalog(req, res, () => {}),
    /Choose sales_channel_id/,
  );
  req.query.sales_channel_id = "sc_other";
  await assert.rejects(
    authorizeCompanyCatalog(req, res, () => {}),
    /Sales channel not available/,
  );
  req.query.sales_channel_id = "sc_B";
  await authorizeCompanyCatalog(req, res, () => {});
  await setCompanyCatalogPricing(req, res, () => {});
  assert.equal(req.pricingContext.sales_channel_id, "sc_B");
});
test("catalog rejects mismatched currency before and after native cart normalization", async () => {
  const { req, res } = fixture();
  await authorizeCompanyCatalog(req, res, () => {});
  req.pricingContext.currency_code = "usd";
  await assert.rejects(
    setCompanyCatalogPricing(req, res, () => {}),
    /Company currency/,
  );
  delete req.query.region_id;
  await assert.rejects(
    authorizeCompanyCatalog(req, res, () => {}),
    /region_id is required/,
  );
});


test("catalogue pricing receives declared extension attributes after Company authorization", async () => {
  const { B2BExtensionRegistry } = await import("../src/extensions/index.ts");
  const { req, res, service } = fixture();
  const observed: any[] = [];
  Object.assign(service, { extensions: new B2BExtensionRegistry().register({
    id: "catalogue.contract", commercial_keys: ["contract_tier"],
    commercialContext(input) { observed.push(input); return { contract_tier: "gold" }; },
  }) });
  await authorizeCompanyCatalog(req, res, () => {});
  await setCompanyCatalogPricing(req, res, () => {});
  assert.equal(req.pricingContext.contract_tier, "gold");
  assert.equal(observed.length, 1);
  assert.equal(observed[0].target, "pricing");
  assert.equal(observed[0].company_id, "co_A");
  assert.equal(observed[0].customer_id, "alice");
  assert.deepEqual(req.pricingContext.customer.groups, []);
  assert.equal(req.pricingContext.currency_code, "eur");
});
