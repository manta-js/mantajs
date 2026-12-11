# Integration scenarios

1. Product without rule: minimum1. Set product fallback12, targeted allB2B6, Company3. Effective Company minimum3; two variant lines1+2 pass, aggregate2 fails. Group size has no influence. A fallback1 must not lower a targeted6.
2. Set latest targeted value null: fallback becomes effective. Another Company not in the audience sees only its applicable lists/default. Quantity0/fractional values are refused.
3. Shop amount250EUR, common B2B100EUR, Company150EUR: minimum100. Native merchandise90 after discounts fails with missing10, independently of shipping/taxes/company credit. No rule means no constraint. Explicit targeted0 disables; USD lists do not affect EUR.
4. Approve an audited cart amount0 exception with merchant/motif. Checkout may pass amount despite other lists. Move the cart to another Company: exception ignored. Quantity minimum remains enforced.
5. Reuse an identical merchant request key: same version returned. Change its input:409. Competing expected-version edits: one commits, the other conflicts. Revoked keys and Customer actor IDs never become merchant credentials.
6. Existing carts revalidate current rules on mutation/checkout. A minimum spanning variants requires atomic multi-variant add when initial single variants are insufficient. B2C never loads this policy. Negotiated backend quantities are validated; negotiated amount enforcement is outside this candidate's checkout-only amount contract.

Execute these on owned disposable Factory data with exact package/backend/build/seed tuple. Unit mocks do not prove native hook ordering, authorization, migrations or integrated checkout.
