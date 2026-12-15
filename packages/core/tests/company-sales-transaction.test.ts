import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import B2BCoreService from "../src/modules/b2b-core/service.ts";

type Row = Record<string, any>;

/** Native repository.create persists into the UnitOfWork; raw execute never autoflushes. */
function fixture() {
  const sequence: string[] = [];
  const delivered: any[] = [];
  const tables: Record<string, Row[]> = {
    b2b_company: [{ id: "existing-company", name: "Existing" }],
    b2b_company_address: [],
    b2b_company_group: [{ id: "group" }],
    b2b_company_group_membership: [],
    sales_assignment: [],
  };
  const pending: { table: string; row: Row }[] = [];
  let tx: any;
  let counter = 0;
  const persist = (table: string) => ({
    create: async (input: Row[], context: any) => {
      assert.equal(context.transactionManager, tx);
      return input.map((data) => {
        const row = { id: `${table}-${++counter}`, ...data };
        pending.push({ table, row });
        sequence.push(`persist:${table}`);
        return row;
      });
    },
    list: async (filters: Row) =>
      tables[table].filter((row) =>
        Object.entries(filters).every(([key, value]) =>
          Array.isArray(value) ? value.includes(row[key]) : row[key] === value,
        ),
      ),
  });
  const flush = async (label: string) => {
    sequence.push(label);
    for (const { table, row } of pending.splice(0)) tables[table].push(row);
  };
  const service = new B2BCoreService({
    baseRepository: {
      getFreshManager: () => ({}),
      serialize: async (value: any) => value,
      transaction: async (callback: any) => {
        const before = structuredClone(tables);
        sequence.push("begin");
        tx = {
          flush: async () => flush("flush"),
          execute: async (sql: string, values: any[] = []) => {
            if (sql.includes("pg_advisory_xact_lock")) {
              sequence.push("portfolio-lock");
              return [];
            }
            if (sql.includes("for update")) return [{ id: "group" }];
            if (sql === "select company")
              return tables.b2b_company.filter((row) => row.id === values[0]);
            if (sql === "select billing")
              return tables.b2b_company_address.filter(
                (row) => row.company_id === values[0],
              );
            if (sql === "select memberships")
              return tables.b2b_company_group_membership;
            throw new Error(`Unexpected SQL: ${sql}`);
          },
        };
        try {
          const result = await callback(tx);
          await flush("commit-flush");
          sequence.push("commit");
          return result;
        } catch (error) {
          for (const table of Object.keys(tables))
            tables[table] = before[table];
          pending.splice(0);
          sequence.push("rollback");
          throw error;
        }
      },
    },
    event_bus: {
      emit: async (events: any[]) => {
        assert.equal(sequence.at(-1), "commit");
        delivered.push(...events);
      },
    },
    b2bCompanyService: persist("b2b_company"),
    b2bCompanyAddressService: persist("b2b_company_address"),
    b2bCompanyGroupService: persist("b2b_company_group"),
    b2bCompanyGroupMembershipService: persist("b2b_company_group_membership"),
  } as any, { commerce: { mode: "mixed" } });
  return { service, tables, sequence, delivered, transaction: () => tx };
}

const provenance = {
  actor: { type: "user" as const, id: "representative" },
  origin: "admin" as const,
};
const input = { name: "Created", billing_address: { city: "Paris" } };

test("company and billing are visible to sales raw SQL in the same uncommitted transaction", async () => {
  const f = fixture();
  f.service.registerSalesPortfolioAdapter({
    companyCreated: async (id, audit, context) => {
      assert.equal(context.transactionManager, f.transaction());
      assert.equal(audit?.actor?.id, "representative");
      assert.equal(f.sequence.includes("commit"), false);
      assert.equal(
        (
          await (context.transactionManager as any).execute("select company", [
            id,
          ])
        ).length,
        1,
        "new Company must be flushed before the sales SQL callback",
      );
      assert.equal(
        (
          await (context.transactionManager as any).execute("select billing", [
            id,
          ])
        ).length,
        1,
      );
      f.sequence.push("sales-callback");
      f.tables.sales_assignment.push({
        company_id: id,
        user_id: "representative",
      });
    },
    assertSingle: async () => {},
  });
  const company = await f.service.createCompanyWithBilling(input, provenance);
  assert.equal(f.tables.sales_assignment[0].company_id, company.id);
  assert.ok(f.sequence.indexOf("flush") < f.sequence.indexOf("sales-callback"));
  assert.equal(f.sequence.filter((step) => step === "commit").length, 1);
  assert.equal(f.delivered.length, 1);
});

test("a failed sales callback rolls back flushed company, billing and assignment without events", async () => {
  const f = fixture();
  f.service.registerSalesPortfolioAdapter({
    companyCreated: async (id, _audit, context) => {
      assert.equal(context.transactionManager, f.transaction());
      assert.equal(
        f.tables.b2b_company.some((row) => row.id === id),
        true,
      );
      assert.equal(f.tables.b2b_company_address.length, 1);
      f.tables.sales_assignment.push({ company_id: id });
      throw new Error("synthetic assignment failure");
    },
    assertSingle: async () => {},
  });
  await assert.rejects(
    f.service.createCompanyWithBilling(input, provenance),
    /synthetic assignment failure/,
  );
  assert.deepEqual(
    f.tables.b2b_company.map((row) => row.id),
    ["existing-company"],
  );
  assert.deepEqual(f.tables.b2b_company_address, []);
  assert.deepEqual(f.tables.sales_assignment, []);
  assert.deepEqual(f.delivered, []);
  assert.equal(f.sequence.at(-1), "rollback");
});

test("company creation without the optional adapter keeps native commit-time flushing", async () => {
  const f = fixture();
  await f.service.createCompanyWithBilling(input, provenance);
  assert.equal(f.sequence.includes("flush"), false);
  assert.equal(f.tables.b2b_company.length, 2);
  assert.equal(f.tables.b2b_company_address.length, 1);
  assert.equal(f.delivered.length, 1);
});

test("single mode rejects a newly persisted group overlap before commit and rolls it back", async () => {
  const f = fixture();
  f.service.registerSalesPortfolioAdapter({
    companyCreated: async () => {},
    assertSingle: async (context) => {
      assert.equal(context.transactionManager, f.transaction());
      assert.equal(f.sequence.includes("commit"), false);
      assert.ok(f.sequence.includes("portfolio-lock"));
      const members = await (context.transactionManager as any).execute(
        "select memberships",
      );
      if (members.some((row: Row) => row.company_id === "existing-company"))
        throw new Error("single representative overlap");
    },
  });
  await assert.rejects(
    f.service.addCompaniesToGroup("group", ["existing-company"], provenance),
    /single representative overlap/,
  );
  assert.deepEqual(f.tables.b2b_company_group_membership, []);
  assert.deepEqual(f.delivered, []);
  assert.equal(f.sequence.at(-1), "rollback");
});

test("group mutation without the optional adapter keeps native commit-time flushing", async () => {
  const f = fixture();
  await f.service.addCompaniesToGroup(
    "group",
    ["existing-company"],
    provenance,
  );
  assert.equal(f.sequence.includes("flush"), false);
  assert.equal(f.tables.b2b_company_group_membership.length, 1);
});
