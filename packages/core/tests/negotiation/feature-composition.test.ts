import assert from "node:assert/strict";
import test from "node:test";
import {
  registerNegotiationFeature,
  negotiationFeatures,
  assertNegotiationOrigin,
} from "../../src/negotiation/lib/features";
function fixture() {
  const engine = { negotiationFeatures: new Set<string>() };
  return { engine, scope: { resolve: () => engine } };
}
test("shared engine alone has no business initiation", () => {
  const { scope } = fixture();
  assert.deepEqual(negotiationFeatures(scope), {
    customer: false,
    merchant: false,
  });
  assert.throws(() => assertNegotiationOrigin(scope, "customer"));
  assert.throws(() => assertNegotiationOrigin(scope, "merchant"));
});
test("independent facades activate one origin, together reuse the same engine", () => {
  const { scope, engine } = fixture();
  registerNegotiationFeature(scope, "quotation");
  assert.deepEqual(negotiationFeatures(scope), {
    customer: true,
    merchant: false,
  });
  assert.doesNotThrow(() => assertNegotiationOrigin(scope, "customer"));
  assert.throws(() => assertNegotiationOrigin(scope, "merchant"));
  registerNegotiationFeature(scope, "sales-proposals");
  assert.deepEqual(negotiationFeatures(scope), {
    customer: true,
    merchant: true,
  });
  assert.equal(engine.negotiationFeatures.size, 2);
  assert.throws(
    () => registerNegotiationFeature(scope, "quotation"),
    /already registered/,
  );
});
test("a broken or missing shared engine fails closed", () => {
  const scope = {
    resolve: () => {
      throw new Error("broken engine");
    },
  };
  assert.throws(() => negotiationFeatures(scope), /broken engine/);
  assert.throws(
    () => registerNegotiationFeature(scope, "quotation"),
    /broken engine/,
  );
});

test("quote request detail keeps its customer origin for case-insensitive HTTP paths", async () => {
  const { globalProposition } = await import("../../src/negotiation/lib/admin-commercial.ts");
  const proposition = {
    id: "quote_customer",
    origin: "customer",
    stage: "negotiation",
    company_id: "company_a",
  };
  const engine = {
    negotiationFeatures: new Set(["quotation"]),
    retrieveProposition: async () => proposition,
  };
  const scope: any = {
    resolve: (name: string) =>
      name === "b2b_proposition_management"
        ? engine
        : { retrieveCompany: async () => ({ id: "company_a" }) },
  };
  const request = (path: string) =>
    ({ scope, originalUrl: path, params: { id: proposition.id } }) as any;
  assert.equal(
    await globalProposition(
      request("/admin/b2b/quote-requests/quote_customer"),
    ),
    proposition,
  );
  assert.equal(
    await globalProposition(
      request("/ADMIN/B2B/QUOTE-REQUESTS/quote_customer"),
    ),
    proposition,
  );
});

test("Sales Proposals installs without enabling buyer quotation initiation", () => {
  const { scope } = fixture();
  registerNegotiationFeature(scope, "sales-proposals");
  assert.deepEqual(negotiationFeatures(scope), {
    customer: false,
    merchant: true,
  });
  assert.throws(() => assertNegotiationOrigin(scope, "customer"));
  assert.doesNotThrow(() => assertNegotiationOrigin(scope, "merchant"));
});


test("a custom backend feature reuses Core negotiation without installing a business facade", () => {
  const { scope } = fixture();
  const origins: ("customer" | "merchant")[] = ["merchant"];
  registerNegotiationFeature(scope, { id: "custom-sales-process", origins });
  origins.push("customer");
  assert.deepEqual(negotiationFeatures(scope), { customer: false, merchant: true });
  assert.throws(() => assertNegotiationOrigin(scope, "customer"));
  assert.throws(() => registerNegotiationFeature(scope, { id: "custom-sales-process", origins: ["customer"] }), /already registered/);
});
test("custom feature configuration fails closed for invalid origins and reserved identities", () => {
  const { scope } = fixture();
  for (const feature of [{id: "custom", origins: []}, {id: "quotation", origins: ["merchant"]}, {id: "custom", origins: ["intruder"]}]) {
    assert.throws(() => registerNegotiationFeature(scope, feature as any));
  }
  assert.deepEqual(negotiationFeatures(scope), { customer: false, merchant: false });
});
