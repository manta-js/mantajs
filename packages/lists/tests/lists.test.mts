import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertAccess,
  selectItems,
  copyInput,
  validateList,
  validateItem,
} from "../src/lib/policy.ts";
const personal = {
  id: "l1",
  scope: "personal",
  customer_id: "cus1",
  company_id: null,
  title: "Weekly",
  published: false,
} as const;
test("personal lists reject another Customer and a Company context", () => {
  assert.doesNotThrow(() =>
    assertAccess(personal, { scope: "personal", customer_id: "cus1" }),
  );
  assert.throws(() =>
    assertAccess(personal, { scope: "personal", customer_id: "cus2" }),
  );
  assert.throws(() =>
    assertAccess(personal, {
      scope: "company",
      customer_id: "cus1",
      company_id: "co1",
    }),
  );
});
test("Company lists require exact Company; active Buyer is checked at runtime boundary", () => {
  const list = {
    ...personal,
    scope: "company",
    customer_id: null,
    company_id: "co1",
  } as const;
  assert.doesNotThrow(() =>
    assertAccess(list, {
      scope: "company",
      customer_id: "cus2",
      company_id: "co1",
    }),
  );
  assert.throws(() =>
    assertAccess(list, {
      scope: "company",
      customer_id: "cus2",
      company_id: "co2",
    }),
  );
});
test("published product lists require Company context and remain read-only for buyers", () => {
  const list = {
    ...personal,
    scope: "template",
    customer_id: null,
    published: true,
  } as const;
  assert.doesNotThrow(() =>
    assertAccess(list, { scope: "company", customer_id: "cus1", company_id:"co1" }, "read"),
  );
  assert.throws(() => assertAccess(list, { scope:"personal", customer_id:"cus1" }, "read"));
  assert.throws(() =>
    assertAccess(list, { scope: "personal", customer_id: "cus1" }, "write"),
  );
  assert.throws(() =>
    assertAccess(
      { ...list, published: false },
      { scope: "personal", customer_id: "cus1" },
    ),
  );
});
test("cart selection rejects empty, unknown and duplicate ids; all transfers variant/quantity only", () => {
  const items = [
    { id: "i1", variant_id: "v1", quantity: 2 },
    { id: "i2", variant_id: "v2", quantity: 3 },
  ];
  assert.deepEqual(selectItems(items), [
    { variant_id: "v1", quantity: 2 },
    { variant_id: "v2", quantity: 3 },
  ]);
  assert.deepEqual(selectItems(items, ["i2"]), [
    { variant_id: "v2", quantity: 3 },
  ]);
  for (const ids of [[], ["missing"], ["i1", "i1"]])
    assert.throws(() => selectItems(items, ids));
});
test("copy has independent target ownership and excludes publication, price and stock", () => {
  const source = {
    ...personal,
    scope: "template",
    customer_id: null,
    published: true,
    price: 8,
    stock: 5,
  } as const;
  assert.deepEqual(
    copyInput(
      source,
      { scope: "company", customer_id: "cus1", company_id: "co1" },
      "Implantation",
    ),
    {
      scope: "company",
      customer_id: null,
      company_id: "co1",
      title: "Implantation",
      published: false,
    },
  );
});
test("invalid ownership combinations, publication and quantities are rejected", () => {
  assert.throws(() => validateList({ ...personal, company_id: "co1" }));
  assert.throws(() => validateList({ ...personal, published: true }));
  for (const quantity of [0, -1, 1.5, 10001, NaN])
    assert.throws(() => validateItem({ variant_id: "v1", quantity }));
  assert.deepEqual(validateItem({ variant_id: "v1", quantity: 2 }), {
    variant_id: "v1",
    quantity: 2,
  });
});
