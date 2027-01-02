# Sales Proposal

[Guide](https://mantajs.com/docs/plugins/sales-proposals/) · [Français](https://mantajs.com/fr/docs/plugins/sales-proposals/) · [Changelog](https://mantajs.com/docs/changelog/#beta-8)

![Review a proposal and its revisions](https://mantajs.com/docs/images/sales-desk/en-details.png)

## Quick start

```sh
npx create-manta-app@1.1.0-beta.9.1 my-shop --composition sales-proposals
```

Choose Manta or Forge. For an existing installation use Medusa 2.25.9 and matching Manta 1.1.0-beta.9 packages.

A merchant can prepare an order for a company. A buyer can ask for a price or request help with a cart. Sales Desk keeps the request, published versions and decisions together on a single proposal backed by a Medusa draft order.

## Apply a promotion

Open an editable proposal, quote request or assistance request. In **Summary**, open the **…** menu and choose **Edit promotions**. Select a promotion or remove an existing one. **Cancel** discards your changes. **Save** updates the draft total. Publish the revision to share the new total with the buyer.

The editor requires the same permissions as a B2B draft order. Closed proposals cannot be edited.

## Find work in the dashboard

In the B2B workspace, expand **Sales**. Each enabled option adds a shortcut alongside **Drafts** and **Carts**.

| View | Started by | Filter |
| --- | --- | --- |
| Proposals | A merchant preparing an order | `intent=prepared_order` |
| Quote requests | A buyer requesting a price | `intent=quote` |
| Assistance | A buyer asking for help with a cart | `intent=assistance` |

Disabling an entry point removes its shortcut. Existing records stay in the full list. Even without the plugin, **Sales** contains **Drafts** and **Carts**. Select **Orders** directly to see placed orders.

## Development setup

Install Core, Dashboard and Sales Proposal at the same version. Use Medusa 2.25.9. Register Core first and add this entry to the backend plugins array. Run Medusa migrations and rebuild the dashboard after installation.

```ts
{
  resolve: "@mantajs/sales-proposals",
  options: {
    merchant: true,
    quote: true,
    assistance: true,
    merchant_cart: false,
    changes: true,
  },
}
```

These options supply the initial defaults. After running the plugin migrations, open **Settings → Sales Desk** and save the five store-wide choices. Changing them requires `store:update`. Disabling new requests preserves existing proposals and history. Read the effective flags from `GET /store/b2b/starter-capabilities` under `extensions.sales_proposals`. Each company request still requires buyer access.

## Prepare an offer

Create a company draft. Pick a shipping address for an initial calculation or send `shipping_address_id: null` on creation to let the buyer choose at checkout. Read the draft version with `GET /admin/b2b/sales-proposals?draft_order_id=…`. Publish through `POST /admin/b2b/sales-proposals` with the draft ID, version and intent. Include the observed proposal revision if the draft already has a proposal.

A buyer reads the published snapshot at `/store/b2b/sales-proposals/{id}` with the required `X-Manta-Company-Id` header. Use `checkout-delivery` to choose an address and then a carrier. Refresh the draft version after each change. Show the difference between the published and checkout totals before acceptance. Acceptance records the agreement. Confirmation places the native order.

Keep the plugin installed while shared drafts remain active. Core retains their ownership records and blocks unguarded edits if the plugin is removed.

## Test on disposable data

- [Merchant preparation](docs/recipes/merchant-sales-proposal.md)
- [Buyer quote request](docs/recipes/customer-rfq.md)

## Help a buyer with an existing cart

Enable **Turn a buyer’s cart into a proposal** in **Settings → Sales Desk**. Open an active cart under **B2B → Sales → Carts** and select **Convert to proposal** below the total. Add an optional message and expiry, choose whether to notify the buyer by email, then confirm. The buyer can review the proposal in their account. The original cart becomes **Transferred** and can no longer be checked out. Cancelling before confirmation leaves it unchanged.

An open cart shows **Abandoned** after 15 days without recorded activity. Viewing the cart alone does not reset this timer. You can still prepare a proposal from it.

## Record a sale agreed in person

Open **Sales → Drafts** in the B2B workspace. Complete the company, contact and order details. In the **Summary** footer, use **Convert to order** to record an agreed sale directly. Record any offline payment separately on the order. Use **Convert to proposal** when the buyer needs to review the offer. Shared drafts leave the private list and follow the proposal workflow.

Use **Sales → Proposals**, **Quote requests** or **Assistance** to find the corresponding records. Filter by status or the party expected to act. You can search by the buyer’s email address.

To withdraw an open offer, choose **Cancel proposal** from the proposal’s actions menu and confirm. The draft and history remain available. A request awaiting its first offer uses **Decline request** instead.

## Review and revise an offer

The header shows the current version and status. Expand **Activity** to read earlier exchanges. Select a published version to see the products, prices, taxes and delivery terms recorded at that time. The activity menu lets you leave a private note or edit the follow-up. Buyers can request changes on a published version. The merchant replies by publishing updated terms with an optional message.

Open **Summary → ⋯ → Edit items**, change a line and save. Review the total, then select **Publish version** below the summary. Add a message if needed. When email is configured, **Notify the buyer by email** is checked by default. Clear it to publish only in the buyer’s account. An email retry does not publish a second version.

## Find a converted proposal

Accepting an offer records the buyer's agreement. Placing the order converts the existing Medusa draft. The order keeps its ID and appears in **Orders**. Payment and capture are tracked separately.

Open a converted proposal and select **Proposal converted to order** in **Activity** to open the order. The order timeline begins at checkout with the final amount. Earlier versions and change requests remain in the proposal.

Use `GET /admin/b2b/sales-proposals?status=confirmed` to list conversions. To retrieve a particular order's negotiation, use `GET /admin/b2b/sales-proposals?order_id={order_id}`. An order created directly returns an empty list.

## Pay a negotiated order with Stripe

Enable Medusa's Stripe provider in the buyer's region and connect the signed webhook to Medusa. Use test credentials for development. Keep the secret key and webhook signing secret on the backend. The storefront only needs a publishable key.

If the purchase needs approval, the requester submits the accepted revision. The requester or any active admin of that company can start checkout. Once a payment is in progress, resume it as the same buyer. [Approvals](https://mantajs.com/docs/plugins/approvals/#shared-budget) checks the member’s remaining budget across carts and proposals. A change to the revision or delivery terms requires a fresh review.

1. Accept the final revision and delivery total. Call `POST /store/b2b/sales-proposals/{id}/confirm` with `{"revision":2,"provider_id":"pp_stripe_stripe"}`, using the actual revision.
2. On HTTP 202 with `placement.requires_action`, pass `payment_session.data.client_secret` to Stripe.js in the buyer's browser. Never log the secret or submit card data to Manta.
3. After Stripe confirmation, repeat the same request with `"stripe_confirmed":true`. Medusa checks the provider before converting the draft. A signed webhook may already have completed the order.
4. Display confirmation only when the response contains an order. If authorization is pending, resume the same request as the same buyer. Keep the original revision, payment method and company header.

For a standard Medusa system payment, send `pp_system_default` in the initial request and skip Stripe.js.
