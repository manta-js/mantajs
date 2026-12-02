import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareCompanyOrderInput } from "../src/workflows/company-order";
import {
  attributedCompany,
  orderContextCompany,
  orderSelection,
} from "../src/steps/company-resources";
const company = {
  id: "A",
  name: "Company A",
  status: "active",
  currency_code: "eur",
  email: "accounts@company.test",
};
function scope(customerLookup?: (id: string) => any) {
  return {
    resolve: (name: string) =>
      name === "b2b_core"
        ? {
            retrieveCompany: async () => company,
            listCompanyAddresses: async (filter: any) => [
              {
                id: "address",
                company_id: "A",
                kind: filter.kind,
                address_1: "1 Company Avenue",
                city: "Paris",
                country_code: "fr",
                postal_code: "75001",
                company: "Company A",
              },
            ],
            listBuyers: async () => [
              { company_id: "A", customer_id: "buyer", active: true },
            ],
          }
        : name === "region"
          ? {
              retrieveRegion: async () => ({
                id: "region",
                currency_code: "eur",
              }),
            }
          : {
              retrieveCustomer: async (id: string) =>
                customerLookup
                  ? customerLookup(id)
                  : { id, email: "buyer@person.test" },
            },
  } as any;
}
const input = {
  company_id: "A",
  region_id: "region",
  sales_channel_id: "channel",
  items: [{ variant_id: "variant", quantity: 1 }],
  actor_id: "merchant",
};
test("merchant order without a Customer keeps Company contact out of native find-or-create identity", async () => {
  const result = await prepareCompanyOrderInput(
    scope(() => {
      throw Error("should not resolve a Customer");
    }),
    input,
  );
  assert.equal(result.customer_id, undefined);
  assert.equal(result.email, undefined);
  assert.equal(result.billing_address.company, "Company A");
  assert.equal(result.additional_data.b2b.customer_id, null);
  assert.equal(result.additional_data.b2b.actor_id, "merchant");
  assert.equal(result.additional_data.b2b.origin, "admin");
});
test("explicit buyer identity is retained separately from Company-owned addresses", async () => {
  const result = await prepareCompanyOrderInput(scope(), {
    ...input,
    customer_id: "buyer",
  });
  assert.equal(result.customer_id, "buyer");
  assert.equal(result.email, undefined);
  assert.equal(result.shipping_address.company, "Company A");
});
test("order selection validates paging and keeps native filters rather than paging contexts", () => {
  assert.deepEqual(
    orderSelection({
      limit: "10",
      offset: "30",
      q: "Alice",
      status: "canceled",
    }),
    {
      filters: { q: "Alice", status: "canceled" },
      limit: 10,
      offset: 30,
      order: { created_at: "DESC", id: "ASC" },
    },
  );
  assert.throws(() => orderSelection({ limit: 0 }), /limit between/);
});

test("order selection accepts the documented maximum page of 100 and refuses 101", () => {
  assert.equal(orderSelection({ limit: "100" }).limit, 100);
  assert.throws(() => orderSelection({ limit: "101" }), /limit between/);
});

test("order Company id comes from the attribution while the legal name stays from the snapshot", async () => {
  const binding = {
    company_id: "A",
    snapshot: { company: { name: "Company A at purchase", slug: "a" } },
  };
  const detail = await orderContextCompany(
    scope(() => {
      throw Error("should not read the live Company when the snapshot is named");
    }),
    binding,
  );
  assert.equal(detail.id, "A");
  assert.equal(detail.name, "Company A at purchase");
  assert.deepEqual(attributedCompany(binding), detail);
});

test("a snapshot cannot override the attributed Company id", async () => {
  const binding = {
    company_id: "A",
    snapshot: { company: { id: "B", name: "Company A at purchase" } },
  };
  assert.equal((await orderContextCompany(scope(), binding)).id, "A");
  assert.equal(attributedCompany(binding).id, "A");
});

test("a partial snapshot is completed from the live Company and keeps the attributed id", async () => {
  const binding = { company_id: "A", snapshot: { company: { slug: "old-a" } } };
  const detail = await orderContextCompany(scope(), binding);
  assert.equal(detail.id, "A");
  assert.equal(detail.name, "Company A");
  assert.equal(detail.slug, "old-a");
  assert.deepEqual(attributedCompany(binding, company), detail);
});

test("explicit descending Order ID is not overwritten by a tie breaker", () => {
  assert.deepEqual(orderSelection({ order: "-id" }).order, { id: "DESC" });
  assert.deepEqual(orderSelection({ order: "id" }).order, { id: "ASC" });
});

for (const customerId of [undefined, "buyer"]) {
  test(`transaction email does not become native customer identity (${customerId ?? "no customer"})`, async () => {
    const result = await prepareCompanyOrderInput(scope(), {
      ...input,
      customer_id: customerId,
      email: "receiving@company.test",
      shipping_phone: "+33123456789",
    });
    assert.equal(result.customer_id, customerId);
    assert.equal(
      result.email,
      undefined,
      "native find-or-create must not receive the transaction email",
    );
    assert.equal(
      (result.additional_data.b2b as any).contact_email,
      "receiving@company.test",
    );
  });
}
