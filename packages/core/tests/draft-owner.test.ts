import test from "node:test";
import assert from "node:assert/strict";
import { asValue, createContainer } from "@medusajs/framework/awilix";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { registerDraftOwner } from "../src/lib/draft-owner";
import {
  withDraftOperationPolicies,
  registerDraftOperationPolicy,
} from "../src/lib/draft-operation-policy";
import { readStarterCapabilities } from "../src/lib/starter-capabilities";

function fixture(owner?: string) {
  const scope = createContainer();
  scope.register({
    [ContainerRegistrationKeys.PG_CONNECTION]: asValue({
      raw: async () => ({ rows: owner ? [{ owner, reference: "r" }] : [] }),
    }),
    b2b_core: asValue({
      commerce: { mode: "mixed" },
      extensions: { list: () => [] },
    }),
  });
  return { scope, params: { id: "draft" }, method: "POST" } as any;
}
test("a missing draft owner blocks writes, personal drafts remain usable", async () => {
  let writes = 0;
  const job = async () => ++writes;
  await assert.rejects(
    withDraftOperationPolicies(fixture("partner"), job),
    /owner/i,
  );
  assert.equal(writes, 0);
  assert.equal(await withDraftOperationPolicies(fixture(), job), 1);
});
test("an owner must provide its policy and cannot be registered twice", async () => {
  const req = fixture("partner");
  const owner = {
    id: "partner",
    policy: "partner-policy",
    capabilities: () => ({ enabled: true, canInitiate: false }),
    management: async () => undefined,
    verify: async () => false,
    transfer: async () => null,
  };
  registerDraftOwner(req.scope, owner);
  assert.throws(() => registerDraftOwner(req.scope, owner));
  await assert.rejects(
    withDraftOperationPolicies(req, async () => 1),
    /owner/i,
  );
  registerDraftOperationPolicy(req.scope, {
    id: owner.policy,
    run: (_, __, next) => next(),
  });
  assert.equal(await withDraftOperationPolicies(req, async () => 1), 1);
  const out = await readStarterCapabilities(req.scope);
  assert.equal(out.extensions?.partner.read, true);
  assert.equal(out.extensions?.partner.canInitiate, false);
});
