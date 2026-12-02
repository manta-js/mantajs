import { test } from "node:test";
import assert from "node:assert/strict";
import {
  companyDocuments,
  directoryRows,
  enrichCompanyCounts,
} from "../src/lib/company-directory.ts";
import { companyEventIds } from "../src/lib/company-search-events.ts";

test("projection searches live employee and billing contact details but location remains billing", async () => {
  const fixtureData = {
    b2b_company_address: [
      {
        id: "bill",
        company_id: "A",
        kind: "billing",
        city: "Paris",
        country_code: "fr",
        company: "Trading Name",
        first_name: "Alice",
        last_name: "Durand",
        phone: "+3312345",
      },
      {
        id: "ship",
        company_id: "A",
        kind: "shipping",
        city: "Lyon",
        country_code: "fr",
      },
    ],
    b2b_buyer: [{ id: "buyer", company_id: "A", customer_id: "customer" }],
    customer: [
      {
        id: "customer",
        first_name: "Camille",
        last_name: "Martin",
        email: "camille@example.test",
      },
    ],
  };
  const isFixtureEntity = (
    entity: string,
  ): entity is keyof typeof fixtureData => Object.hasOwn(fixtureData, entity);
  const query = {
    graph: async ({ entity }: { entity: string }) => ({
      data: isFixtureEntity(entity) ? fixtureData[entity] : [],
    }),
  };
  assert.deepEqual((await query.graph({ entity: "__proto__" })).data, []);
  assert.deepEqual((await query.graph({ entity: "constructor" })).data, []);
  const [doc] = await companyDocuments([{ id: "A", name: "Company" }], {
    container: { query },
  });
  assert.equal(doc.city, "Paris");
  assert.equal(doc.country_code, "fr");
  for (const term of [
    "Trading Name",
    "Alice",
    "Durand",
    "+3312345",
    "Camille",
    "Martin",
    "camille@example.test",
    "Lyon",
  ])
    assert.ok(doc.contact_text.includes(term.toLowerCase()));
  assert.deepEqual(doc.customer_ids, ["customer"]);
  assert.deepEqual(doc.buyer_ids, ["buyer"]);
  const empty = await companyDocuments([{ id: "A" }], {
    container: { query: { graph: async () => ({ data: [] }) } },
  });
  assert.equal(empty[0].contact_text, "");
  assert.deepEqual(empty[0].customer_ids, []);
});

test("cursor projection reads past the first 200 records", async () => {
  const calls: any[] = [];
  const all = Array.from({ length: 405 }, (_, i) => ({
    id: String(i).padStart(4, "0"),
  }));
  const rows = await directoryRows(
    {
      graph: async (input: any) => {
        calls.push(input);
        const cursor = input.filters.$and?.[1].id.$gt;
        return {
          data: all.filter((row) => !cursor || row.id > cursor).slice(0, 200),
        };
      },
    },
    "customer",
    ["id"],
  );
  assert.equal(rows.length, 405);
  assert.equal(calls.length, 3);
});

test("directory counts return aggregate results without fetching child records", async () => {
  let calls = 0;
  const database: any = {
    raw: async (sql: string, bindings: unknown[]) => {
      calls++;
      assert.ok(sql.includes("b2b_order_context"));
      assert.deepEqual(bindings, [["A", "B"]]);
      return {
        rows: [
          {
            company_id: "A",
            buyer_count: "2",
            sales_representative_count: "1",
            order_count: "100003",
          },
        ],
      };
    },
  };
  const rows = await enrichCompanyCounts(database, [
    { id: "A", city: "", country_code: "" },
    { id: "B", city: "Paris", country_code: "fr" },
  ]);
  assert.equal(calls, 1);
  assert.equal(rows[0].order_count, 100003);
  assert.equal(rows[0].buyer_count, 2);
  assert.equal(rows[0].sales_representative_count, 1);
  assert.equal(rows[0].city, null);
  assert.equal(rows[1].order_count, 0);
  assert.equal(rows[1].city, "Paris");
});

test("empty directory page does not query aggregate data", async () => {
  const database: any = {
    raw: () => {
      throw new Error("No query for an empty page");
    },
  };
  assert.deepEqual(await enrichCompanyCounts(database, []), []);
});

test("deleted or reassigned buyers refresh previous and current owners", async () => {
  const query = {
    graph: async (input: any) => {
      assert.equal(input.withDeleted, true);
      return { data: [{ id: "buyer", company_id: "B" }] };
    },
    search: async (input: any) => {
      assert.deepEqual(input.filters, { buyer_ids: { $overlaps: ["buyer"] } });
      return { data: [{ id: "A" }], search_result: { metadata: { count: 1 } } };
    },
  };
  assert.deepEqual(
    await companyEventIds(
      { name: "b2b_core.b2b-buyer.deleted", data: { id: "buyer" } },
      { container: { query } },
    ),
    ["B", "A"],
  );
});

test("accented company names are searchable without any email or address enrichment", async () => {
  const source = [
    { id: "maison", name: "Maison Émeraude" },
    { id: "distribution", name: "Émeraude Distribution" },
  ];
  const docs = await companyDocuments(source, {
    container: { query: { graph: async () => ({ data: [] }) } },
  });
  assert.equal(docs[0].normalized_name, "maison emeraude");
  assert.equal(docs[1].normalized_name, "emeraude distribution");
  assert.equal(docs[0].name, "Maison Émeraude");
  assert.equal(docs[1].name, "Émeraude Distribution");
  for (const doc of docs) assert.equal(doc.contact_text, "");
});

test("postal and contact search is folded while original display and filter values survive", async () => {
  const [doc] = await companyDocuments([{ id: "A", name: "ÉMERAUDE" }], {
    container: {
      query: {
        graph: async ({ entity }: any) => ({
          data:
            entity === "b2b_company_address"
              ? [
                  {
                    id: "billing",
                    company_id: "A",
                    kind: "billing",
                    city: "ÉVRY",
                    country_code: "fr",
                    first_name: "ÉLOÏSE",
                    last_name: "Lefe\u0300vre",
                  },
                ]
              : [],
        }),
      },
    },
  });
  assert.equal(doc.normalized_name, "emeraude");
  assert.equal(doc.city, "ÉVRY");
  assert.equal(doc.normalized_city, "evry");
  assert.ok(doc.contact_text.includes("eloise lefevre"));
});
