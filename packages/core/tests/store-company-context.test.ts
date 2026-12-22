import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { storeCompanyId } from "../src/extensions";

test("the Store company belongs to this request only", () => {
  for (const id of ["comp_a", "comp_b", "comp_a"])
    assert.equal(storeCompanyId({ headers: { "x-manta-company-id": id } }), id);
  for (const id of [undefined, "", " ", "a,b", "a, b", ["a","b"], "../bad"])
    assert.throws(() => storeCompanyId({ headers: { "x-manta-company-id": id } }), /X-Manta-Company-Id/);
});
