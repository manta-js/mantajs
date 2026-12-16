# Core walkthroughs

[English guide](index.md) · [Français](../fr/recipes.md)

Use separate browser profiles for the merchant and each buyer. Work with test accounts and the system test payment.

## Start with a new company

1. Keep merchant review enabled and submit a request at `/business-access` with a new customer account.
2. Approve the request in the Dashboard to create a company. Refresh the applicant’s workspace and check the company name and Admin role in **Team**.

[Review admission settings](companies-access.md)

## Complete a shared purchase

1. As the company Admin, invite a colleague from **Team**. In the second browser profile, sign in with the invited email and accept. Check that the new Member sees the team without invitation links or controls.
2. Have the Admin add a variant, then let the Member open the same cart and complete checkout without an approval step.
3. Compare the order number in both company workspaces and in the Dashboard. Expect one order.

[Review checkout steps](purchasing.md)

## Compare prices

In mixed mode, record a variant’s personal price. Set a different active price for the same variant and currency for one company. Check the company price in the catalogue and cart, then return to personal shopping and verify the original price.

[Set a company price](catalogue-pricing.md)
