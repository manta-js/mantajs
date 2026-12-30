# Shared carts and checkout

[Sales Proposal](https://mantajs.com/docs/plugins/sales-proposals/) covers merchant offers, quote requests and cart assistance. [Approvals](https://mantajs.com/docs/plugins/approvals/) lets company admins set purchase rules. Both plugins and Stripe test support are preselected. Use `--composition core --no-stripe` for Core and Dashboard alone.

[English guide](index.md) · [Français](../fr/purchasing.md)

Prepare a purchase with a colleague and review the total before placing the order.

## Work on the same cart

In this example, Karim, a Member of Northstar Sports, adds two pairs of Skyline Runner at €60 each to the shared cart. Alice, an Admin, refreshes the cart, checks the subtotal of €120 before tax and shipping, then confirms the order. Members have no spending limit by default. With Approvals, a company admin can require a review before checkout. Company prices, stock, shipping and payment rules apply to both.

## When two carts share a budget

Submitting a request keeps its cart for review. The next item you add from the catalog goes into another cart. Both carts still draw on the same monthly limit for that member in that company.

With €200 left, two €200 carts can both look eligible. The first payment session reserves the amount. The second purchase needs approval unless the reservation is released. Sending or approving a request alone reserves nothing. An admin can authorize an exception. The order counts toward the member’s spending even if the admin pays.

[Review the spending breakdown](https://mantajs.com/docs/plugins/approvals/#shared-budget)

## Prepare the purchase

1. Sign in and select the company in Manta’s workspace selector. Confirm the company name before adding products.
2. Select a variant, review its price, enter a quantity and add it to the cart.
3. Check the billing and delivery addresses, currency, contact email and delivery phone.
4. Continue through shipping and payment, review the final totals and place the order. Your environment’s configured payment provider determines the payment step.

Checkout requires a valid contact email and a non-empty delivery phone number. Enter these transaction contacts in the cart even if a colleague places the order. The contact is not silently inferred from the person clicking Place order.

An open cart does not freeze commercial conditions. Before completion, Manta refreshes the applicable company prices. Re-read the current totals, shipping and payment state before confirming. Only the placed order preserves its historical prices.

Expected result: the company’s order list contains the new order. It retains the company identity, addresses and attribution as they were when placed. Later address changes do not rewrite that order.

## If checkout stops

Refresh the cart and company order list before placing another order. A lost response does not prove that checkout failed. If access is refused, check the selected company and ask the merchant to verify company status and company membership. For a held or transferred cart, the merchant checks the preparation state.

[Find your company order](orders.md)
