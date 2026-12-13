import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type SalesRepresentativeService from "../src/modules/sales-representative/service";

/** Executed by `medusa exec` after native migrations in a disposable application.
 * A second invocation after migration replay proves persisted state, not fixtures. */
export default async function verify({ container }: ExecArgs) {
  const users = container.resolve(Modules.USER);
  const orders = container.resolve(Modules.ORDER);
  const core = container.resolve("b2b_core");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  // Module migration names share one journal: both Core roles and Sales tables
  // must exist regardless of plugin installation order.
  const roles = await db.raw("select table_name from information_schema.columns where table_schema=current_schema() and table_name in ('b2b_buyer','b2b_company_invitation') and column_name='role' order by table_name");
  assert.deepEqual(roles.rows.map((row: {table_name:string})=>row.table_name),["b2b_buyer","b2b_company_invitation"]);

  const phase = process.env.SALES_NATIVE_PHASE ?? "fresh";
  const statePath = process.env.SALES_NATIVE_STATE!;
  assert(statePath, "SALES_NATIVE_STATE must point into the disposable recipe");
  if (phase === "preinstall") {
    const user = await users.createUsers({ email: "sales-existing@example.test", first_name: "Existing" });
    const company = await core.createCompanyWithBilling({ name: "Company before Sales install", slug: "sales-before-install" });
    const order = await orders.createOrders({ currency_code: "eur", items: [] });
    await writeFile(statePath + ".existing", JSON.stringify({user:user.id,company:company.id,order:order.id}));
    console.log("SALES_NATIVE_PREINSTALL_PASS");
    return;
  }
  const sales = container.resolve<SalesRepresentativeService>("sales_representative");
  if (phase === "upgrade") {
    const { readFile } = await import("node:fs/promises");
    const existing = JSON.parse(await readFile(statePath + ".existing", "utf8"));
    assert.equal((await users.retrieveUser(existing.user)).email, "sales-existing@example.test");
    assert.equal((await core.retrieveCompany(existing.company)).name, "Company before Sales install");
    assert.equal((await orders.retrieveOrder(existing.order)).currency_code, "eur");
    assert.deepEqual(await sales.factsForResources("order", [existing.order]), {});
    assert.deepEqual((await sales.effectiveRepresentatives([existing.company]))[existing.company], []);
    console.log("SALES_NATIVE_EXISTING_DATA_PASS");
  }
  if (phase === "replay") {
    const { readFile } = await import("node:fs/promises");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    const fact = await sales.getFactByKey(state.key);
    assert.equal(fact.responsible_user_id, state.first);
    assert.equal(fact.state, "committed");
    assert.equal((await sales.effectiveRepresentatives([state.company]))[state.company][0].user_id, state.second);
    const predicate = sales.portfolioQuery.orderPredicate("o.id", [state.first]);
    const matched = await db.raw(`select o.id from "order" o where ${predicate.sql}`, predicate.bindings);
    assert.deepEqual(matched.rows.map((row: {id: string}) => row.id), [state.order]);
    console.log("SALES_NATIVE_REPLAY_PASS");
    return;
  }
  const [first, second] = await users.createUsers([
    { email: "sales-first@example.test", first_name: "First", last_name: "Sales" },
    { email: "sales-second@example.test", first_name: "Second", last_name: "Sales" },
  ]);
  const company = await core.createCompanyWithBilling({ name: "Sales native disposable Company", slug: "sales-native-disposable" });
  const order = await orders.createOrders({ currency_code: "eur", items: [] });
  assert.equal(await sales.getProfile(first.id), null);
  await sales.setCompanyRepresentative(company.id, first.id, second.id);
  assert.equal((await sales.listRepresentatives(50, 0, "First")).sales_representatives[0].user_id, first.id);
  const input = {
    name: "order.placed", company_id: company.id, subject_type: "order", subject_id: order.id,
    dedupe_key: `order.placed:${order.id}`, occurred_at: new Date().toISOString(),
    actor_id: second.id, actor_type: "user",
  };
  const prepared = await sales.prepareOrderValidation(input, "validation-native", false);
  assert.equal(prepared.responsible_user_id, first.id);
  await sales.setCompanyRepresentative(company.id, second.id, second.id);
  assert.equal((await sales.prepareOrderValidation(input, "validation-native", true)).id, prepared.id);
  await sales.commitFact(input.dedupe_key, order.id);
  assert.equal((await sales.prepareOrderValidation(input, "another-validation", true)).responsible_user_id, first.id);
  await assert.rejects(() => sales.commitFact(input.dedupe_key, "another-order"), /another resource/);
  await assert.rejects(() => sales.captureFact({...input, company_id: "another-company"}), /reused/);
  await assert.rejects(() => sales.setCompanyRepresentative(company.id, "missing-user", second.id), /not found/);
  const current = sales.portfolioQuery.portfolioPredicate("c.id", [second.id]);
  assert.deepEqual((await db.raw(`select c.id from b2b_company c where ${current.sql}`, current.bindings)).rows, [{id:company.id}]);
  const historic = sales.portfolioQuery.orderPredicate("o.id", [first.id]);
  assert.deepEqual((await db.raw(`select o.id from "order" o where ${historic.sql}`, historic.bindings)).rows, [{id:order.id}]);
  await users.softDeleteUsers([first.id]);
  assert.deepEqual((await db.raw(`select o.id from "order" o where ${historic.sql}`, historic.bindings)).rows, [{id:order.id}]);
  assert.equal((await sales.factsForResources("order", [order.id]))[order.id][0].actor_id, second.id);
  await writeFile(statePath, JSON.stringify({ company:company.id, order:order.id, key:input.dedupe_key, first:first.id, second:second.id }));
  console.log("SALES_NATIVE_FRESH_PASS");
}
