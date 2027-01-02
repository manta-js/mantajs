# Purchase approvals

[Guide](https://mantajs.com/docs/plugins/approvals/) · [Français](https://mantajs.com/fr/docs/plugins/approvals/) · [Changelog](https://mantajs.com/docs/changelog/#beta-8)

![Add items after a rejected request](https://mantajs.com/docs/images/approvals/edit-purchase.png)

## Quick start

```sh
npx create-manta-app@1.1.0-beta.9.1 my-shop --composition approvals
```

Choose Manta or Forge. For an existing installation use Medusa 2.25.9 and matching Manta 1.1.0-beta.9 packages.

Company admins set purchase rules in their company workspace. Members start with unlimited purchases. A rule applies only to one membership, even when the same person buys for multiple companies. Admins can always place their own orders.

| Rule | When the member needs an admin |
| --- | --- |
| Unlimited | Never |
| Always request approval | Every order, including a free order |
| Per order | The final purchase amount exceeds the limit |
| Monthly budget | The amount plus orders and outstanding reservations exceeds the monthly limit |

The exact limit is allowed. Monthly periods start at midnight UTC on the first of each month. Each member has one rule. An amount limit in EUR requires approval for a USD purchase. The plugin does not convert currencies.

## Two carts, one monthly budget

Karim can spend €500 a month without approval. After a €300 order he opens two €200 carts. Both can look eligible. As soon as one checkout reserves €200, the other needs approval. If the reservation is released, check again. If checkout completes, the €200 moves from reserved to ordered.

Submitting a request freezes that cart. Neither a pending request nor approval reserves money. An admin can allow a specific purchase above the limit. The resulting order still counts towards the member’s spending.

[Deux paniers et un budget mensuel](https://mantajs.com/fr/docs/plugins/approvals/#shared-budget) · [Store API](https://mantajs.com/docs/reference/store-api/#purchase-approvals)

## Review and place an order

If Karim wants to spend another €300 after his first €300 order, he reviews delivery and sends a request. Alice, a company admin, reviews the products and amount, selects **Approve** and can then choose **Place order**. If they leave, they can resume from Approvals. Approval does not charge a payment method.

Any active admin at the same company or the original requester can complete an approved purchase. Once payment starts, a second buyer cannot pay for that same purchase while the reservation is active. No assignment or new role is needed. A requester cannot approve their own purchase.

To approve, send `{"status":"approved"}` to `POST /store/b2b/approvals/:id`. The response records the approver in `handled_by`. Only `consumed_order_id` records a completed order.

The admin can reject a request and leave an optional message of up to 1,000 characters in `rejection_reason`. Rejection releases the cart without charging the buyer or consuming budget. The requester can open the rejected request, read the message and select **Edit purchase**. On `GET /store/b2b/approvals/:id`, `can_edit` is true only for the requester on the latest rejected or invalidated request for an open cart without a reservation. Make changes using this request’s `cart_id`. The catalog keeps adding products to the current shopping cart. Checkout evaluates the current total again. If approval is still required, resubmitting creates a separate request. The original amount and reason remain in the history. For a negotiated proposal, **View proposal** opens the offer and preserves the agreed terms.

To change a pending purchase, invalidate the request before editing. A different amount, revision, month or rule requires a fresh review. A purchase with a payment reservation stays locked until payment is resolved.

Team spending shows member purchases, dates and amounts, including purchases completed by a company admin on a member's behalf. If both orders are placed, Karim’s spending is €600, including the approved exception. Reservations are shown separately. Orders placed directly by admins are outside the member budget ledger. Existing orders from before installation are not imported.

## Configure the backend

With Medusa 2.25.9 and the matching Manta packages installed, register both the plugin and the checkout extension. Merge the following entries into the existing configuration and keep any other extensions.

```ts
import { createApprovalsExtension } from "@mantajs/approvals/extensions"

const plugins = [
  { resolve: "@mantajs/core", options: { extensions: [createApprovalsExtension()] } },
  { resolve: "@mantajs/approvals", options: {} },
]
```

Run `npx medusa db:migrate` before starting the backend. Add `"approvals"` to `manta.plugins` in the storefront's Next configuration and rebuild. Sales Proposal is optional. When installed, use the matching implementation that supports delegated checkout of an accepted revision.

## Concurrent checkouts

Treat `can_place: true` as a snapshot. On `POST /store/b2b/carts/:id/payment-sessions`, the budget check and reservation share a PostgreSQL transaction. In addition to the cart lock, the service serializes access by company and buyer, then locks the budget row for that currency and UTC month. A member can spend up to `limit − committed − reserved` without approval.

If a competing checkout returns `400 not_allowed` requiring approval, reread `GET /store/b2b/carts/:id/approval`. Check `approval_required` and any existing request before offering to submit one. After a timeout, check the order and payment state before retrying.

[Transaction](https://github.com/manta-js/mantajs/blob/main/packages/approvals/src/modules/approval/service.ts) · [Reservation and completion](https://github.com/manta-js/mantajs/blob/main/packages/approvals/src/lib/flow.ts)

## Store API

Authenticate as a customer and send the publishable key and `X-Manta-Company-Id`. All routes below are relative to `/store/b2b`.

| Method and path | Purpose |
| --- | --- |
| GET /approval-policies | Own policy for members, team policies and current spending for admins |
| POST /approval-policies | Admin sets buyer_id, currency_code, mode and decimal string limit |
| GET /carts/:id/approval | Check eligibility without reserving funds |
| GET /draft-orders/:id/approval | Check an accepted proposal revision |
| GET /approvals | List requests visible to the caller |
| GET /approvals/:id | Read the submitted purchase |
| POST /approvals | Submit cart_id or a draft_order resource_reference and expected_revision |
| POST /approvals/:id | Set status to approved, rejected or invalidated |

```json
{"buyer_id":"buyer_alice","currency_code":"eur","mode":"monthly","limit":"500"}
```

Use a positive decimal for `monthly` and `per_order`. Use `"0"` for `unlimited` and `always`. The server retrieves the amount and the active membership independently. Creating a request records a notification event. To send email, configure recipients and a Medusa notification provider and call `dispatchApprovalNotifications` from your worker.

Adapted from the Medusa B2B starter. See NOTICE.md and LICENSE.
