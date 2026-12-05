# Use cases and Admin guide

Use synthetic Company A and Company B, Customer A as active Buyer only in A, merchant User M, native Company cart A in EUR, and native totals: item_total96 and item_tax_total16 (EUR80 merchandise). Keep credentials in local environment variables, not documentation/screenshots.

1. As M in Admin **Purchase rules**, choose Store/default/EUR, set100, explain the decision and save. History records version1 and M. GET the Store evaluation as Customer A: missing20, allowedfalse. Checkout must refuse without an Order. Add/remove lines remains possible.
2. As M choose Company/A/EUR, set70 and save. The same cart now passes with sourcecompany. Change that Company amount to blank/null to inherit: source returns shop. Set0 to explicitly disable: sourcecompany, allowedtrue.
3. Restore Company inheritance. Choose Cart/cartA/EUR, set0 and reason `Approved trial order`. The cart now passes without a Sales Proposal, quotation, transfer or native draft. Only the merchant can grant this exception.
4. Read the cart as Customer B or after revoking A's Buyer membership: refuse, including with a still-valid login session. Try setting cart metadata minimum_amount0 as Customer A: no effect on the policy. Try the Admin write as Customer A:401. Test a read-only merchant role: write403 where RBAC is enabled.
5. Simultaneously save two changes with expected_version1: one succeeds, the other conflicts. Repeat the first successful request key verbatim: no additional history row. Reuse it with changed amount:409.
6. Attempt a cart exception in USD while its Company/cart is EUR, or after completion: refuse. Native B2C carts and merchant Sales Proposals do not acquire this minimum.

Admin displays latest20 revisions and their reason/merchant; the API paginates the full history. Captures of this page must come from the integrated candidate on synthetic data; no screenshot is supplied as a substitute for that test.

## Product packs

A native variant representing a pack of4 can consume4 units of a shared inventory item via inventory_items.required_quantity. Cart quantity1 means one pack; its price is the pack price. That is distinct from a rule forcing a piece SKU's cart quantity to a multiple of4. Native price.min_quantity selects a price tier and is not a prohibition. This plugin does not add quantity-increment validation or alter native inventory consumption.

Test fixtures should be torn down by deleting synthetic carts/Companies via supported APIs after documenting policies; audit rows need an explicit archival/removal plan, not routine destructive rollback. Do not run these scenarios on production data or live payment providers.


## Three-level policy recipe

Use an isolated test cart whose discounted, tax-exclusive merchandise amount is80EUR. Shipping and taxes do not help reach the minimum. Set BACKEND_URL, ADMIN_TOKEN, COMPANY_ID, CART_ID, CUSTOMER_TOKEN and PUBLISHABLE_KEY to synthetic fixtures; preserve policy rows returned by each write for their next expected_version.

```sh
curl --fail-with-body -X POST "$BACKEND_URL/admin/b2b/purchase-rules" \
 -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
 -d '{"scope":"shop","scope_id":"default","currency_code":"eur","amount":"100","expected_version":0,"reason":"Wholesale floor","request_key":"recipe-shop-eur-1"}'
curl --fail-with-body "$BACKEND_URL/store/b2b/companies/$COMPANY_ID/carts/$CART_ID/purchase-rules" \
 -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY"
```

Expected: allowed=false, merchandise_amount=80, minimum_amount=100, missing_amount=20, source=shop. Write Company amount90 with scope=company/scope_id=COMPANY_ID and its own request_key (initial expected_version0): source becomes company, missing10. Write Cart amount0 with scope=cart/scope_id=CART_ID: source=cart, allowed=true, minimum0. Zero disables that level's minimum; it does not mean inheritance. Change the Cart row to amount=null with the returned Cart version and a new request_key: source returns to Company90. Set Company amount=null using its returned version: source returns to shop100. Setting all three to null yields source=none/minimum0.

Replay an unchanged request_key/body: same policy ID/version and no new audit row. Reuse that key with a changed amount: conflict. Submit a new key with an obsolete expected_version: conflict; reread and decide rather than incrementing locally. For an existing policy, expected_version0 is not a reset operation. Each scope/currency has its own version stream.

## Refusal and operation boundaries

A Buyer from Company B using Company A's path/cart must fail before evaluation exposes policy history. Revoke A's membership and retry with the same Customer session: denied. A Company-scoped native RBAC merchant must fail the generic Admin read/write even if scope_id names its own Company; these global APIs require an unscoped native permission context. A valid secret API key through Basic may succeed with matching native policies; audit actor_type must be api-key and actor_id the key's ID, never its creator.

An insufficient B2B cart must fail both Company completion and the native complete-cart path, with purchase_minimum_not_met and no Order. A read alone does not reserve the policy: repeat validation after a merchant policy change to prove checkout uses the current value. The minimum validator exempts B2C cart completion, draft creation and direct order creation, and is not injected into Sales Proposal acceptance. Those exemptions are deliberate supported operation boundaries, not a promise that other validators or native inventory/payment checks cannot refuse them.

After applying a native discount that reduces merchandise below the threshold, evaluation and completion must use the reduced amount. Verify actual native totals; do not derive the basis from a display subtotal that includes tax/shipping. For EUR0.001 values, preserve native decimal units and precision. Teardown only test-owned policy/version/cart/order fixtures in the isolated database; there is no public delete-policy API.

## Minimum policy and audit history

![Minimum policy and audit history in the integrated Medusa Admin](images/admin.png)

The browser saved a EUR 23 shop minimum, reloaded it, then restored zero. Both changes remain visible in the audit history; zero disables the inherited minimum. Captured on Medusa 2.23.0 with synthetic data; this illustration is not a qualification of every host/provider configuration.
