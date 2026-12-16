import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import * as models from "../src/modules/b2b-core/models";
import B2BCoreService from "../src/modules/b2b-core/service";
import * as admin from "../src/lib/admin";
import { enrichCompanyCounts } from "../src/lib/company-directory";

const source = path.resolve(__dirname, "../src");
test("Core no longer exposes Sales Representative models or CRUD while retaining Company/Buyer", () => {
  assert.equal("SalesRepresentative" in models, false);
  assert.ok(
    models.Company &&
      models.Buyer &&
      models.CompanyAddress &&
      models.OrderContext,
  );
  const service = new B2BCoreService({}, { commerce: { mode: "mixed" } });
  assert.equal("listSalesRepresentatives" in service, false);
  assert.equal("createSalesRepresentatives" in service, false);
  assert.equal("salesRepresentatives" in admin, false);
  assert.equal("removeSalesRepresentative" in admin, false);
  assert.equal(typeof admin.companies, "function");
  assert.equal(typeof admin.buyers, "function");
  const joiner = service.__joinerConfig();
  assert.ok(!JSON.stringify(joiner).includes("SalesRepresentative"));
});

test("Company package removes the former API routes and native User association links", () => {
  for (const relative of [
    "api/admin/b2b/companies/[company_id]/sales-representatives/route.ts",
    "api/admin/b2b/companies/[company_id]/sales-representatives/[user_id]/route.ts",
    "links/native-sales-representative.ts",
    "links/sales-representative-native.ts",
  ])
    assert.equal(existsSync(path.join(source, relative)), false, relative);
});

test("Company detail has no representative assignment card or merchant-user picker", () => {
  const page = readFileSync(
    path.join(source, "admin/routes/b2b/[id]/page.tsx"),
    "utf8",
  );
  assert.doesNotMatch(page, /sales.?representative|repColumns|\/admin\/users/i);
  assert.match(page, /<CompanyInvitations companyId=\{company.id\}/);
  assert.match(page, /<CompanyBuyerAccess active=/);
  assert.doesNotMatch(page, /Create buyer|Add existing customer/);
  assert.match(page, /title=\{coreLabel\("Buyers"\)\}/);
  assert.match(page, /Shipping addresses/);
});

test("Company aggregates do not query or expose a removed association table", async () => {
  const rows = await enrichCompanyCounts(
    {
      raw: async (sql: string) => {
        assert.doesNotMatch(sql, /sales_representative/i);
        return {
          rows: [{ company_id: "company", buyer_count: "2", order_count: "3" }],
        };
      },
    } as any,
    [{ id: "company" }],
  );
  assert.equal(rows[0].buyer_count, 2);
  assert.equal(rows[0].order_count, 3);
  assert.equal("sales_representative_count" in rows[0], false);
});

test("retirement migration drops only the former association and rollback recreates no identities", async () => {
  const { Migration20261202230000 } =
    await import("../src/modules/b2b-core/migrations/Migration20261202230000.ts");
  const up: string[] = [],
    down: string[] = [];
  await Migration20261202230000.prototype.up.call({
    addSql: (sql: string) => up.push(sql),
  } as any);
  await Migration20261202230000.prototype.down.call({
    addSql: (sql: string) => down.push(sql),
  } as any);
  assert.deepEqual(up, ['drop table if exists "b2b_sales_representative";']);
  assert.doesNotMatch(up.join("\n"), /cascade/i);
  assert.match(
    down.join("\n"),
    /create table if not exists "b2b_sales_representative"/,
  );
  assert.doesNotMatch(
    down.join("\n"),
    /insert into|delete from|drop table|create table (?:if not exists )?"(?:user|customer|b2b_company)"/i,
  );
});

test("tracked migration snapshot retires the association while retaining Company and Buyer schemas", () => {
  const snapshot = JSON.parse(
    readFileSync(
      path.join(source, "modules/b2b-core/migrations/.snapshot-b2b-core.json"),
      "utf8",
    ),
  );
  const tables = snapshot.tables.map((table: { name: string }) => table.name);
  assert.ok(!tables.includes("b2b_sales_representative"));
  assert.ok(tables.includes("b2b_company"));
  assert.ok(tables.includes("b2b_buyer"));
});
