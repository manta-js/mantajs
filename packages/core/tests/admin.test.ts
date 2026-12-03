import { test } from "node:test";
import assert from "node:assert/strict";
import { addresses, address, companies } from "../src/lib/admin.ts";

function response() {
  return {
    statusCode: 200,
    data: null as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.data = data;
      return this;
    },
    send() {
      return this;
    },
  };
}
const input = {
  kind: "billing",
  label: "Billing",
  address_1: "12 Test Street",
  city: "Paris",
  postal_code: "75011",
  country_code: "fr",
};
test("company creation rejects email and phone as company attributes", async () => {
  for (const field of ["email", "phone"]) {
    const req = {
      method: "POST",
      body: {
        name: "Company",
        slug: "company",
        [field]: field === "email" ? "buyer@example.test" : "+33123",
      },
      scope: { resolve: () => ({}) },
    } as any;
    await assert.rejects(companies(req, response() as any), new RegExp(field));
  }
});
test("a second billing address is refused before writing another address", async () => {
  let writes = 0;
  const svc = {
    retrieveCompany: async () => ({ id: "A" }),
    listCompanyAddresses: async () => [
      { id: "billing-A", company_id: "A", kind: "billing" },
    ],
    createCompanyAddresses: async () => {
      writes++;
      return {};
    },
  };
  const req = {
    method: "POST",
    params: { company_id: "A" },
    body: input,
    scope: { resolve: () => svc },
  } as any;
  await assert.rejects(addresses(req, response() as any), /billing address/i);
  assert.equal(writes, 0);
});
test("an address cannot be updated or deleted through a different company URL", async () => {
  let writes = 0;
  const svc = {
    retrieveCompanyAddress: async () => ({ id: "address-B", company_id: "B" }),
    updateCompanyAddresses: async () => {
      writes++;
    },
    softDeleteCompanyAddresses: async () => {
      writes++;
    },
  };
  for (const method of ["POST", "DELETE"]) {
    const req = {
      method,
      params: { company_id: "A", address_id: "address-B" },
      body: { city: "Paris" },
      scope: { resolve: () => svc },
    } as any;
    await assert.rejects(address(req, response() as any), /Address not found/);
  }
  assert.equal(writes, 0);
});
test("address update cannot turn a shipping address into a second billing address", async () => {
  let writes = 0;
  const svc = {
    retrieveCompanyAddress: async () => ({
      id: "shipping-A",
      company_id: "A",
      kind: "shipping",
    }),
    listCompanyAddresses: async () => [
      { id: "billing-A", company_id: "A", kind: "billing" },
    ],
    updateCompanyAddresses: async () => {
      writes++;
      return {};
    },
  };
  const req = {
    method: "POST",
    params: { company_id: "A", address_id: "shipping-A" },
    body: { kind: "billing" },
    scope: { resolve: () => svc },
  } as any;
  await assert.rejects(address(req, response() as any), /billing address/i);
  assert.equal(writes, 0);
});
test("company listing forwards server-side search, status, order and pagination", async () => {
  let seen: any;
  const svc = {
    search: async (input: any) => {
      seen = {
        filter: input.filters,
        config: input.pagination,
        options: input.search_options,
      };
      return { data: [], search_result: { metadata: { count: 31 } } };
    },
  };
  const req = {
    method: "GET",
    query: {
      q: "Rivage",
      status: "active",
      offset: "20",
      limit: "10",
      order: "-name",
    },
    scope: { resolve: () => svc },
  } as any;
  const res = response();
  await companies(req, res as any);
  assert.deepEqual(seen.config, {
    skip: 20,
    take: 10,
    order: { name: "DESC", id: "ASC" },
  });
  assert.equal(seen.options.count, "exact");
  assert.equal(seen.options.typo_tolerance, false);
  assert.equal(seen.filter.status, "active");
  assert.equal(seen.filter.q, "rivage");
  assert.deepEqual(res.data, {
    companies: [],
    count: 31,
    offset: 20,
    limit: 10,
  });
});

test("search defaults to native relevance and ordinary lists keep stable creation order", async () => {
  for (const [query, expectedOrder] of [
    [{ q: "Camille Martin" }, undefined],
    [
      { q: "Camille Martin", order: "name" },
      { name: "ASC", id: "ASC" },
    ],
    [{}, { created_at: "DESC", id: "ASC" }],
    [{ q: "   " }, { created_at: "DESC", id: "ASC" }],
  ] as const) {
    let pagination: any;
    const directory = {
      search: async (input: any) => {
        pagination = input.pagination;
        return { data: [], search_result: { metadata: { count: 0 } } };
      },
    };
    await companies(
      { method: "GET", query, scope: { resolve: () => directory } } as any,
      response() as any,
    );
    assert.deepEqual(pagination.order, expectedOrder);
  }
});

test("search tries precise all-term matching before native typo fallback", async () => {
  for (const [term, exactCount, expectedCalls] of [
    ["emeraude", 2, 1],
    ["emeraud", 0, 2],
    ["tag emeraud", 0, 2],
    ["alice@example.test", 0, 1],
    ["+33 (0)1 23 45 67 89", 0, 1],
    ["", 0, 1],
  ] as const) {
    const calls: any[] = [];
    const directory = {
      search: async (input: any) => {
        calls.push(input);
        return {
          data: [],
          search_result: {
            metadata: {
              count: input.search_options.typo_tolerance ? 3 : exactCount,
            },
          },
        };
      },
    };
    const res = response();
    await companies(
      {
        method: "GET",
        query: { q: term, country_code: "fr", offset: "10", limit: "5" },
        scope: { resolve: () => directory },
      } as any,
      res as any,
    );
    assert.equal(calls.length, expectedCalls, term);
    assert.equal(calls[0].search_options.typo_tolerance, false);
    assert.equal(calls[0].search_options.match_strategy, "all");
    if (expectedCalls === 2) {
      assert.equal(calls[1].search_options.typo_tolerance, true);
      assert.deepEqual(calls[1].filters, calls[0].filters);
      assert.deepEqual(calls[1].pagination, calls[0].pagination);
    }
    assert.equal(res.data.count, expectedCalls === 2 ? 3 : exactCount);
    assert.equal(res.data.offset, 10);
  }
});

test("company edits change only supplied fields, preserving status and currency", async () => {
  const { company } = await import("../src/lib/admin.ts");
  let saved: any;
  const svc = {
    retrieveCompany: async () => ({
      id: "A",
      status: "suspended",
      currency_code: "usd",
    }),
    // Routed through the business method so status transitions are published.
    updateCompany: async (...args: any[]) => {
      saved = args;
      return { id: args[0], ...args[1] };
    },
  };
  for (const change of [{ name: "Renamed" }, { status: "active" }]) {
    await company(
      {
        method: "POST",
        params: { company_id: "A" },
        body: change,
        auth_context: { actor_type: "user", actor_id: "user_1" },
        scope: { resolve: () => svc },
      } as any,
      response() as any,
    );
    assert.deepEqual(saved, [
      "A",
      change,
      { actor: { type: "user", id: "user_1" }, origin: "admin" },
    ]);
  }
});
test("partial address edits preserve omitted contact fields", async () => {
  let saved: any;
  const svc = {
    retrieveCompanyAddress: async () => ({
      id: "shipping-A",
      company_id: "A",
      kind: "shipping",
      first_name: "Camille",
      last_name: "Martin",
      company: "Atelier",
    }),
    saveCompanyAddress: async (...args: any[]) => {
      saved = args;
      return { id: args[2], ...args[1] };
    },
  };
  await address(
    {
      method: "POST",
      params: { company_id: "A", address_id: "shipping-A" },
      body: { city: "Lyon" },
      scope: { resolve: () => svc },
    } as any,
    response() as any,
  );
  assert.deepEqual(saved, ["A", { city: "Lyon" }, "shipping-A", { origin: "admin" }]);
});

test("company search folds query accents and case without changing exact city filters", async () => {
  const calls: any[] = [];
  const directory = {
    search: async (input: any) => {
      calls.push(input);
      return { data: [], search_result: { metadata: { count: 0 } } };
    },
  };
  await companies(
    {
      method: "GET",
      query: { q: "  ÉMRAUD  ", city: "ÉVRY" },
      scope: { resolve: () => directory },
    } as any,
    response() as any,
  );
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.filters.q, "emraud");
    assert.equal(call.filters.city, "ÉVRY");
  }
});
