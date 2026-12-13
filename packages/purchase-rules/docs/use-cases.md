# Integration scenarios

1. Variant without rule: lot1. Set product fallback12, targeted allB2B6, Company3. Effective Company lot3 per variant:3/6/9 pass; variant A1 plus variant B2 fails. Two lines of the same variant1+2 pass. Group size has no influence. A fallback1 must not lower a targeted6.
2. Set latest targeted value null: fallback becomes effective. Another Company not in the audience sees only its applicable lists/default. Quantity0/fractional values are refused.
3. Shop amount250EUR, common B2B100EUR, Company150EUR: minimum100. Native merchandise90 after discounts fails with missing10, independently of shipping/taxes/company credit. No rule means no constraint. Explicit targeted0 disables; USD lists do not affect EUR.
4. Approve an audited cart amount0 exception with merchant/motif. Checkout may pass amount despite other lists. Move the cart to another Company: exception ignored. Variant quantity multiples remain enforced.
5. Reuse an identical merchant request key: same version returned. Change its input:409. Competing expected-version edits: one commits, the other conflicts. Revoked keys and Customer actor IDs never become merchant credentials.
6. Existing carts revalidate current rules on mutation/checkout. Each variant must independently respect its lot before mutation; there is no rounding or mixing variants. B2C never loads this policy. Accepting a negotiated offer records agreement without placing an Order. Its subsequent Store Buyer Draft placement revalidates current variant lots and merchandise minimum for both Company Buyer roles, before stock/payment/conversion; Cart waivers never apply to a Draft. Manual merchant Admin workflows remain privileged explicit operations.

Execute these on owned disposable Factory data with exact package/backend/build/seed tuple. Unit mocks do not prove native hook ordering, authorization, migrations or integrated checkout.

7. Accept an offer containing an odd quantity for a lot of2: acceptance may succeed, but Buyer placement refuses before stock and Order conversion. Correct the offer through a new merchant revision; the plugin never silently adjusts quantities.
8. With a shop minimum100 and an accepted Draft merchandise amount80, Buyer placement refuses even if a separate real Cart has a merchant waiver0. A current Company/group rule50 may allow the Draft according to the existing targeted selection rules. Global disabled settings stop these validations without authorizing an Employee on their own.
