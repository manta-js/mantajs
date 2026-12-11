---
title: "Buy for a company"
lang: en
status: candidate-preview
---

# Buy for a company

Select a company workspace, prepare its cart and follow its order. Manta preserves the company context while Medusa performs the commerce operations.

<a id="prepare"></a>
## Prepare the purchase

1. Sign in and select the company in Manta’s workspace selector. Confirm the company name before adding products.
2. Choose products and quantities. Company catalogue prices follow Medusa’s rules for that company and its groups.
3. Open the cart and check its shipping address, contact email, phone and currency. Company addresses are shared; a cart-specific address does not rewrite the company address book.
4. Continue through shipping and payment, review the final totals and place the order. Your environment’s configured payment provider determines the payment step.

Expected result: the company’s order list contains the new order. It retains the company identity, addresses and attribution as they were when placed. Later address changes do not rewrite that order.

<a id="shared"></a>
## Pick up a colleague’s cart

Active buyers of the same active Company share its carts and order history. Camille can prepare a cart and Noa can place it. Core keeps Camille as creator and records Noa as the person who placed the order. The order belongs to the Company; it does not become Noa’s personal order.

A held or transferred cart can remain readable while changes are refused. Refresh it and ask the merchant to check its state rather than copying and ordering it again.

<a id="prices-and-promotions"></a>
## Set company prices and promotions

As the merchant, open Core’s **Price Lists** or **Promotions** entry in the Admin. In **Create**, search **Companies** or **Company groups** and select the intended audience. Complete the native Medusa steps, save, then reopen the price list’s **Configuration** or the promotion’s **Conditions** to verify **Company availability**. A Buyer membership grants no discount by itself.

A Company qualifies when it is selected directly **or** belongs to any selected Company group. Other Medusa offer conditions must still match. Personal Customer groups remain separate. Removing a Company from a group affects future pricing, not orders already placed.

Company search and pagination hide Companies already selected directly or covered by a selected group. Removing a group makes its Companies available again, except those still covered by another selected group. Existing selected Companies, including older duplicates with a group, stay visible as chips until you explicitly remove them; opening the form does not change the saved audience.

Groups remain selectable when their current Companies are already selected directly: a group also targets its future members, while individual selections target only those Companies. The picker therefore does not hide a group based on a snapshot of its membership. Directory permissions are required to change these selectors; native dates and other conditions remain editable with the offer’s own permissions.

For promotional campaigns, use Core’s **Campaigns** entry or Dashboard’s B2B **Promotions → Campaigns**. Set the native dates and promotional budget, then attach business-only promotions. Each promotion carries its own audience; the campaign does not propagate targeting. This promotional budget is separate from company purchasing limits.

<a id="merchant"></a>
## Follow purchases in the Admin

Use Core’s company cart, order and draft-order entries for business purchases. Native personal order lists remain separate. A merchant can prepare an order for a company even without linking it to a Customer; Core records the merchant attribution.

<a id="company-operations"></a>
## Manage the company after onboarding

In **Companies**, create or edit the company’s identity and currency. Suspend it to block its buyers’ company Store access while keeping its history; restoration and each Buyer’s active status are separate controls.

In its Buyers view, grant or remove a Customer’s membership using the authorised Admin actions. Removing that membership preserves the native Customer, its personal history and its other company memberships. Invitation acceptance is another route to a membership, distinct from a direct merchant grant.

Maintain the company address book: edit the single billing address; add, edit or soft-delete shipping addresses and choose the default shipping address. The billing address cannot be deleted through these address controls. Transaction addresses keep their historical values.

Use **Company groups** to maintain commercial audiences for price lists and promotions. Groups do not share members, orders or inherited permissions between companies.

Company, Buyer, cart and order tables are paginated. Change page, filters or search to find the required record; a page-size limit is not a global cap of 100 stored companies or members. The [API reference](../core/api.md#common-formats) gives the limits and defaults for each route.

<a id="recover"></a>
## If checkout is interrupted

Refresh the cart and company order list before placing another order. A lost response does not prove that checkout failed. If access is refused, check the selected company and ask the merchant to verify Company status and Buyer membership. For a held or transferred cart, the merchant checks the preparation state.

[Understand Manta](concepts.md) · [Developer cart and order API](../core/api.md#store-routes)

