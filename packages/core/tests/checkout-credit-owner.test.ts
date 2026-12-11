import assert from "node:assert/strict";
import { test } from "node:test";
import { assertCheckoutCreditOwners, checkoutCreditOwnerMetadata } from "../src/extensions/checkout-credit-owner";
const id = "example.ledger";
const metadata = checkoutCreditOwnerMetadata(id);
const lines = [{ metadata }];
const contributor = { id, prepareCheckout() {}, completeCheckout() {}, compensateCheckout() {} };
const registry = (extension = contributor) => ({ list: () => [extension] });
test("unmarked native credit lines remain valid without an extension", () => {
  assert.doesNotThrow(() => assertCheckoutCreditOwners([{ metadata: null }, { metadata: {} }], undefined));
});
test("marked credit fails closed when registry or contributor disappeared", () => {
  assert.throws(() => assertCheckoutCreditOwners(lines, undefined));
  assert.throws(() => assertCheckoutCreditOwners(lines, { list: () => [] }));
  assert.throws(() => assertCheckoutCreditOwners(lines, registry({ ...contributor, id: "other" })));
});
test("every checkout lifecycle callback is required", () => {
  for (const key of ["prepareCheckout", "completeCheckout", "compensateCheckout"])
    assert.throws(() => assertCheckoutCreditOwners(lines, registry({ ...contributor, [key]: undefined } as any)));
});
test("registered contributor settles existing credit even when feature is disabled", () => {
  assert.doesNotThrow(() => assertCheckoutCreditOwners(lines, registry({ ...contributor, feature: { isEnabled: () => false } } as any)));
});
test("present malformed marker cannot become an unmarked native line", () => {
  for (const marker of [null, false, [], {}, { schema_version: 2, extension_id: id }, { schema_version: 1, extension_id: "" }, { schema_version: 1, extension_id: id, ignored: true }])
    assert.throws(() => assertCheckoutCreditOwners([{ metadata: { manta_checkout_extension: marker } }], registry()));
});
test("producer rejects empty extension IDs and returns typed provenance", () => {
  assert.throws(() => checkoutCreditOwnerMetadata(" "));
  assert.deepEqual(metadata, { manta_checkout_extension: { schema_version: 1, extension_id: id } });
});
