import { strict as assert } from "node:assert";
import { test } from "node:test";
import { portfolioPredicate, orderPredicate, anyOrderRepresentativePredicate, normalizeFact, orderValidationAction } from "../src/portfolio";

test("Company tracking is current while order tracking reads the frozen responsible", () => {
  const company = portfolioPredicate("c.id", ["user_a"]);
  const order = orderPredicate("o.id", ["user_a"]);
  assert.match(company.sql, /sales_assignment/);
  assert.match(order.sql, /sales_fact/);
  assert.match(order.sql, /responsible_user_id/);
  assert.match(order.sql, /state='committed'/);
  assert.doesNotMatch(order.sql, /sales_assignment|join "user"/);
  assert.deepEqual(order.bindings, ["user_a"]);
  assert.match(anyOrderRepresentativePredicate("o.id").sql, /responsible_user_id is not null/);
});
test("SQL values remain bound; invalid identifiers fail", () => {
  assert.deepEqual(portfolioPredicate("c.id", ["u' OR true --"]).bindings, ["u' OR true --"]);
  assert.throws(() => orderPredicate("o.id; drop table foo", ["u"]));
  assert.deepEqual(orderPredicate("o.id", []), {sql:"false", bindings:[]});
});
const input = { name:"order.placed", company_id:"co_a", subject_type:"order", subject_id:"order_a", dedupe_key:"order.placed:order_a", occurred_at:"2026-12-12T10:00:00Z", actor_id:"buyer_a", actor_type:"customer", representatives:[{user_id:"user_a",name:"Alice"}] };
test("responsible comes from Company snapshot, never the actor", () => {
  const fact = normalizeFact(input);
  assert.equal(fact.responsible_user_id, "user_a");
  assert.equal(fact.actor_id, "buyer_a");
  assert.equal(normalizeFact({...input,representatives:[]}).responsible_user_id, null);
  assert.throws(() => normalizeFact({...input,responsible_user_id:"buyer_a"}));
  assert.throws(() => normalizeFact({...input,representatives:[...input.representatives,{user_id:"user_b",name:"Bob"}]}));
});
test("a retry preserves a prepared snapshot; only a new leased validation replaces it", () => {
  const previous = {state:"prepared",payload:{validation_id:"v1"}};
  assert.equal(orderValidationAction(previous,"v1",true),"keep");
  assert.equal(orderValidationAction(previous,"v2",false),"keep");
  assert.equal(orderValidationAction(previous,"v2",true),"replace");
  assert.equal(orderValidationAction({...previous,state:"committed"},"v2",true),"keep");
});
