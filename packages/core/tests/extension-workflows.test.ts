import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import {
  createCompanyOrderWorkflow,
  withOrderPlacement,
} from "../src/workflows/company-order.ts";
import { createCompanyDraftOrderWorkflow } from "../src/workflows/company-draft.ts";
import { registerCompanyWorkflow } from "../src/workflows/company-registration.ts";
import { validateCheckoutPurchase } from "../src/lib/extension-runtime.ts";
import {
  B2BExtensionRegistry,
  type B2BPurchaseInput,
  type B2BRegistrationInput,
} from "../src/extensions/index.ts";

const sequence: string[] = [];
const nativeHookInputs: any[] = [];
const hookMutations: string[] = [];
/** A hook callback trying to redirect the operation: must hit a frozen snapshot. */
function tryRedirect(mutate: () => void, read: () => unknown) {
  const before = read();
  try {
    mutate();
    // Sloppy-mode JS silently ignores a frozen write; verify the value too.
    hookMutations.push(read() === before ? "rejected" : "applied");
  } catch (e) {
    hookMutations.push(e instanceof TypeError ? "rejected" : String(e));
  }
}
// Native hooks accept one handler; each node --test file is its own process.
(createCompanyOrderWorkflow.hooks as any).validateCompanyOrder(async (data: any) => {
  sequence.push("native-hook");
  nativeHookInputs.push(data);
  tryRedirect(() => {
    data.purchase.company_id = "B";
  }, () => data.purchase.company_id);
  tryRedirect(() => {
    data.purchase.items[0].quantity = 999;
  }, () => data.purchase.items[0].quantity);
});
(registerCompanyWorkflow.hooks as any).validateCompanyRegistration(async (data: any) => {
  sequence.push("native-hook");
  nativeHookInputs.push(data);
  tryRedirect(() => {
    data.registration.company.name = "Hijacked";
  }, () => data.registration.company.name);
  tryRedirect(() => {
    data.registration.customer_id = "mallory";
  }, () => data.registration.customer_id);
});

/** Records any access to a native write path: reaching it means an effect could happen. */
function effects(touched: string[], name: string) {
  return new Proxy(
    {},
    {
      get: (_target, property) => {
        if (property === "then" || typeof property === "symbol") return undefined;
        touched.push(`${name}.${String(property)}`);
        return () => {
          throw new Error(`native effect reached: ${name}.${String(property)}`);
        };
      },
    },
  );
}

function orderScope(
  registry: B2BExtensionRegistry,
  company: Record<string, any> = { status: "active" },
) {
  const touched: string[] = [];
  const placements: string[] = [];
  const container = createMedusaContainer();
  const address = {
    id: "addr",
    kind: "billing",
    city: "Paris",
    address_1: "1 rue",
    country_code: "fr",
    postal_code: "75001", phone: "+33100000000",
  };
  container.register({
    b2b_core: asValue({
      extensions: registry,
      retrieveCompany: async (id: string) => ({
        id,
        currency_code: "eur",
        ...company,
      }),
      listCompanyAddresses: async () => [address],
      listOrderContexts: async () => [],
      createOrderPlacements: async (data: any) => {
        placements.push(`create:${data.company_id}:${data.customer_id}:${data.origin}:${touched.length}`);
        return { id: "bplace_1", ...data };
      },
      softDeleteOrderPlacements: async (ids: string[]) => {
        placements.push(`delete:${ids.join()}`);
      },
    }),
    [Modules.REGION]: asValue({
      retrieveRegion: async (id: string) => ({ id, currency_code: "eur" }),
    }),
    query: asValue(effects(touched, "query")),
    remoteQuery: asValue(effects(touched, "remoteQuery")),
    [Modules.ORDER]: asValue(effects(touched, "order")),
    link: asValue(effects(touched, "link")),
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  return { container, touched, placements };
}

const orderInput = {
  company_id: "A",
  region_id: "reg",
  sales_channel_id: "sc",
  email: "buyer@example.test",
  items: [{ variant_id: "v1", quantity: 3 }],
  actor_id: "u_1",
  origin: "admin" as const,
};

function refusing(seen: B2BPurchaseInput[]) {
  return new B2BExtensionRegistry().register({
    id: "credit-limit",
    validatePurchase: (input) => {
      sequence.push("extension");
      seen.push(input);
      throw new Error("credit hold");
    },
  });
}

test("an extension refusal stops a backend Company order before native creation", async () => {
  sequence.length = 0;
  const seen: B2BPurchaseInput[] = [];
  const { container, touched, placements } = orderScope(refusing(seen));
  const { errors } = await createCompanyOrderWorkflow(container).run({
    input: orderInput,
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /credit-limit.*credit hold/);
  assert.deepEqual(sequence, ["extension"]);
  assert.deepEqual(touched, []);
  assert.deepEqual(placements, []);
  assert.deepEqual(seen[0], {
    schema_version: 1,
    operation: "order.create",
    commerce_type: "b2b",
    company_id: "A",
    customer_id: null,
    actor: { type: "user", id: "u_1" },
    origin: "admin",
    cart_id: null,
    currency_code: "eur",
    region_id: "reg",
    sales_channel_id: "sc",
    email: "buyer@example.test",
    items: [{ variant_id: "v1", quantity: 3, unit_price: null }],
    total: null,
  });
});

test("Core preconditions still refuse first: an inactive Company never reaches extensions", async () => {
  sequence.length = 0;
  const seen: B2BPurchaseInput[] = [];
  const { container, touched } = orderScope(refusing(seen), {
    status: "suspended",
  });
  const { errors } = await createCompanyOrderWorkflow(container).run({
    input: orderInput,
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /Company must be active/);
  assert.deepEqual(seen, []);
  assert.deepEqual(touched, []);
});

test("accepting extensions run before the single native hook, then native creation proceeds", async () => {
  sequence.length = 0;
  nativeHookInputs.length = 0;
  hookMutations.length = 0;
  const registry = new B2BExtensionRegistry()
    .register({ id: "po-number", validatePurchase: () => void sequence.push("extension") })
    .register({ id: "budget", validatePurchase: () => void sequence.push("extension-2") });
  const { container, touched, placements } = orderScope(registry);
  const { errors } = await createCompanyOrderWorkflow(container).run({
    input: orderInput,
    throwOnError: false,
  });
  // The Core placement precedes any native effect; the native failure
  // compensates it, so no pending provenance outlives the attempt.
  assert.deepEqual(placements, ["create:A:null:admin:0", "delete:bplace_1"]);
  assert.deepEqual(sequence, ["extension-2", "extension", "native-hook"]);
  assert.equal(nativeHookInputs[0].purchase.company_id, "A");
  assert.ok(Object.isFrozen(nativeHookInputs[0].purchase));
  // Only the snapshot is exposed: no `input`/`prepared` reference to rewrite.
  assert.deepEqual(Object.keys(nativeHookInputs[0]), ["purchase"]);
  assert.equal(nativeHookInputs[0].input, undefined);
  assert.equal(nativeHookInputs[0].purchase.items[0].quantity, 3);
  assert.deepEqual(hookMutations, ["rejected", "rejected"]);
  assert.ok(touched.length > 0, "native creation should be reached");
  assert.doesNotMatch(errors[0]?.error?.message ?? "", /credit/);
});

test("draft creation is validated by extensions with its own operation, before native creation", async () => {
  sequence.length = 0;
  const seen: B2BPurchaseInput[] = [];
  const { container, touched } = orderScope(refusing(seen));
  const { errors } = await createCompanyDraftOrderWorkflow(container).run({
    input: {
      ...orderInput,
      items: [{ variant_id: null, title: "Custom", quantity: 1, unit_price: 50 }],
    },
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /credit-limit/);
  assert.equal(seen[0].operation, "draft.create");
  assert.deepEqual(seen[0].items, [{ variant_id: null, quantity: 1, unit_price: 50 }]);
  assert.deepEqual(touched, []);
});

test("a Company draft opens its durable placement before the native creation", async () => {
  sequence.length = 0;
  const { container, touched, placements } = orderScope(new B2BExtensionRegistry());
  await createCompanyDraftOrderWorkflow(container).run({
    input: {
      ...orderInput,
      items: [{ variant_id: null, title: "Custom", quantity: 1, unit_price: 50 }],
    },
    throwOnError: false,
  });
  // Opened with no native effect yet; the native failure compensates it.
  assert.deepEqual(placements, ["create:A:null:admin:0", "delete:bplace_1"]);
  assert.ok(touched.length > 0, "native creation should be reached");
});

test("registration refusal happens before the Company and Buyer are written", async () => {
  sequence.length = 0;
  nativeHookInputs.length = 0;
  hookMutations.length = 0;
  const seen: B2BRegistrationInput[] = [];
  const writes: string[] = [];
  const written: any[] = [];
  const container = createMedusaContainer();
  const registry = new B2BExtensionRegistry().register({
    id: "kyc",
    validateRegistration: (input) => {
      sequence.push("extension");
      seen.push(input);
      if (input.company.name === "Blocked") throw new Error("KYC pending");
    },
  });
  container.register({
    b2b_core: asValue({
      extensions: registry,
      registerCompanyForCustomer: async (input: any) => {
        writes.push(input.name);
        written.push(input);
        return { id: "new", name: input.name };
      },
    }),
  });
  const input = {
    customer_id: "alice",
    name: "Blocked",
    currency_code: "eur",
    billing_address: { city: "Paris" },
    slug: "company-x",
  };
  const refused = await registerCompanyWorkflow(container).run({
    input,
    throwOnError: false,
  });
  assert.match(refused.errors[0].error.message, /kyc.*KYC pending/);
  assert.deepEqual(writes, []);
  assert.deepEqual(sequence, ["extension"]);
  assert.deepEqual(seen[0], {
    schema_version: 1,
    operation: "company.register",
    customer_id: "alice",
    actor: { type: "customer", id: "alice" },
    origin: "store",
    company: { name: "Blocked", currency_code: "eur", billing_address: { city: "Paris" } },
  });
  sequence.length = 0;
  const { result } = await registerCompanyWorkflow(container).run({
    input: { ...input, name: "Fine" },
  });
  assert.equal(result.id, "new");
  assert.deepEqual(writes, ["Fine"]);
  assert.deepEqual(sequence, ["extension", "native-hook"]);
  // The native hook only saw a frozen snapshot and could not redirect the write.
  assert.deepEqual(Object.keys(nativeHookInputs[0]), ["registration"]);
  assert.ok(Object.isFrozen(nativeHookInputs[0].registration.company));
  assert.deepEqual(hookMutations, ["rejected", "rejected"]);
  assert.equal(written[0].customer_id, "alice");
  assert.equal(written[0].name, "Fine");
});

test("checkout validation describes Company and personal carts without inventing a Company", async () => {
  const seen: B2BPurchaseInput[] = [];
  const registry = new B2BExtensionRegistry().register({
    id: "observer",
    validatePurchase: (input) => void seen.push(input),
  });
  const container: any = { resolve: () => ({ extensions: registry, listBuyers: async (filters: any) => {
    assert.deepEqual(filters, {company_id: "A", customer_id: "alice", active: true});
    return [{id: "buyer_alice", company_id: "A", customer_id: "alice", active: true, role: "admin"}];
  } }) };
  const cart = {
    id: "cart_1",
    customer_id: "alice",
    email: "a@example.test",
    currency_code: "eur",
    region_id: "reg",
    sales_channel_id: "sc",
    total: 120,
    items: [{ variant_id: "v1", quantity: 2, unit_price: 60, title: "x" }],
  };
  await validateCheckoutPurchase(container, cart, { company_id: "A", customer_id: "alice" });
  await validateCheckoutPurchase(container, cart, null);
  assert.equal(seen[0].commerce_type, "b2b");
  assert.equal(seen[0].company_id, "A");
  assert.deepEqual(seen[0].actor, { type: "customer", id: "alice" });
  assert.equal(seen[0].operation, "cart.complete");
  assert.equal(seen[0].total, 120);
  assert.deepEqual(seen[0].items, [{ variant_id: "v1", quantity: 2, unit_price: 60 }]);
  assert.equal(seen[1].commerce_type, "b2c");
  assert.equal(seen[1].company_id, null);
  assert.equal(seen[1].customer_id, "alice");
  assert.equal(seen[1].origin, "store");
});

test("the four historical hooks stay exposed in WorkflowResponse.hooks", async () => {
  const { completeCompanyCartWorkflow } = await import(
    "../src/workflows/company-checkout.ts"
  );
  for (const [workflow, hook] of [
    [createCompanyOrderWorkflow, "validateCompanyOrder"],
    [createCompanyDraftOrderWorkflow, "validateCompanyDraft"],
    [registerCompanyWorkflow, "validateCompanyRegistration"],
    [completeCompanyCartWorkflow, "validateCompanyCheckout"],
  ] as const)
    assert.equal(typeof (workflow.hooks as any)[hook], "function", hook);
});

test("the native order input names the Core placement next to the existing metadata", () => {
  const prepared = {
    customer_id: "cus_1",
    metadata: { b2b_context: { company_id: "A" } },
    additional_data: { b2b: { company_id: "A", origin: "admin" } },
  };
  assert.deepEqual(withOrderPlacement(prepared, "bplace_1"), {
    customer_id: "cus_1",
    metadata: { b2b_context: { company_id: "A" }, b2b_placement: "bplace_1" },
    // The trusted hook input binds the placement in the attribution transaction.
    additional_data: {
      b2b: { company_id: "A", origin: "admin", placement_id: "bplace_1" },
    },
  });
  assert.deepEqual(prepared.metadata, { b2b_context: { company_id: "A" } });
  assert.deepEqual(prepared.additional_data.b2b, { company_id: "A", origin: "admin" });
});
