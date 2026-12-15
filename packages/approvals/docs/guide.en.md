# Company purchase approvals

Company Buyer roles come from Core. An active Buyer without an explicit historical role is an Admin. Company Admins have unlimited autonomy. Employees have a monthly limit per Company, Buyer and currency; the default is zero. Zero requires approval even for a free purchase. Limits use UTC calendar months and exact native major currency units, up to 28 integer and 20 fractional digits. No currency conversion is performed.

The amount is the final native Cart total plus its credit-line total: after discounts, tax and shipping, before credit financing. Review delivery and taxes before requesting approval. The backend reloads the authorized shared Company Cart and current Buyer; browser totals, roles and requester IDs cannot authorize a purchase.

An Employee submits a frozen commercial snapshot. A different active Company Admin can approve or reject it. Pending and approved requests freeze ordinary Cart edits; invalidate first to change the purchase, then request again. Repeating submission of the active candidate returns the same request. Rejected or invalidated candidates can start a new audited request. Approval applies once to the exact candidate and its policy/month. Changed pricing, currency, policy or authority requires review again.

Monthly reservations serialize competing checkouts. A reservation is retained across payment action, timeout or unknown outcome; a GET never reserves or releases it. A hold belongs to its original month, including when a payment resumes next month. Only verified checkout rollback/cancellation can release the matching reservation generation. A policy reduction preserves existing consumption and holds; it can block further authorization. Final order consumption and compensation are idempotent.

Company Carts are shared: their creator is historical information, not a private ownership ACL. Other Employees can see that a Cart is blocked and its request ID/status/requester ID, but cannot read another Employee's snapshot or quota. Company Admins can inspect the complete Company request. Merchant users configure policies and inspect audit under native permissions; they cannot approve purchases in a Company Admin's place.

## Notifications and operations

Configure `MANTA_APPROVALS_STOREFRONT_URL=https://shop.example/business-approvals` (a locale prefix is allowed), and a native Medusa email notification provider. Use the real storefront absolute landing URL without query, fragment or credentials. Messages add only `company_id` and `approval_id`; authentication and Company authorization are still required at the landing page. Core's Resend provider consumes the rendered subject, HTML and text supplied by this plugin.

New requests notify distinct active Company Admins. Decisions and invalidations notify the original requester. Recipient addresses are loaded server side. Committed outbox records survive provider errors. Workflow completion wakes delivery; a native job retries up to twenty records each minute, with up to eight attempts, exponential delay from one minute to one hour, and exclusive five-minute leases. A crashed final lease becomes failed. Errors are stored as sanitized categories. Missing URL configuration is a retryable configuration failure, never a successful submission.

`sent` means accepted by the native notification provider, not delivered to an inbox. Retry keeps each native notification/provider idempotency ID; a provider should honor idempotency to avoid duplicate external delivery after a crash. After fixing configuration, a permitted merchant can POST `/admin/approvals/:id/notifications/retry`; it resets the bounded retry counter for pending/failed records, retaining total attempts. It never resets an active claim or a submitted record.

Review requests, notification state and payment reconciliation before intervening. Do not manually release unknown/fundable payment holds. Negotiated native Draft placement uses dedicated callbacks after commercial acceptance; other direct Employee order creation requires its own qualified adapter. A completion-only hook is insufficient to guard arbitrary PSP client-side funding; Core's prepayment authorization guards and the exact installed provider path must also be qualified.

## Installation and customization

Install with Medusa 2.23.1 and Core 1.1.0-beta.1.x or later within major 1. Register `@mantajs/approvals` as a native plugin and its `approval` module through Medusa plugin discovery. Its workflow registration installs the Core extension automatically. No client placement resolver is required. Applications can explicitly supply `createApprovalsExtension({resolvePlacement,resolveDraftPlacement})` or register `approvalPlacementResolver`; a custom resolver must preserve authenticated Company scope and exact server amounts. Native module migrations and the scheduled job must run in production. The default adapter handles native payment finalization using the checked initial session and held receipt; fresh preparations and approval requests still require an active Cart. Custom server resolvers must preserve this lifecycle distinction.

The unpublished legacy monetary migration restores a raw value only if it agrees with the canonical numeric value or its former twelve-place rounding. Conflicting, malformed or unsupported history aborts migration for explicit reconciliation. Back up the database; never silently replace the canonical ledger. Notification downgrade also requires explicit archival.

[HTTP API](api.md) · [Guide français](guide.fr.md)

## Accepted offer, then actual Draft placement

An Employee may accept a published offer as a commercial Company fact without starting payment, reserving quota or creating an Order. The acceptance keeps its first signatory as history. The authenticated Buyer who later places the actual native Draft is checked independently; that Buyer spends their own Company/currency monthly budget shared with Cart purchases.

Draft requests bind the actual resource ID, proposition, current accepted revision and immutable acceptance ID. No Cart is invented. Changing any of these facts requires review; ordinary commercial changes are blocked while a request is pending or approved. A distinct Company Admin decides over-limit requests. One reservation covers the full final Draft amount before financing and before the first payment session, across every installment.

A retained native payment attempt can resume only with the same current actor, accepted candidate, authority and installed receipt providers. Unknown/fundable sessions never free quota automatically. The additive resource migration keeps historical Cart snapshots, hashes and receipt generations intact. [API and resource DTO](api.md).

If a crash occurs after the Draft was already converted, use the proposition's available finalization action. Core resumes its original attempt and receipts for that actual Order, without a new approval or quota reservation. The fresh-Draft advisory endpoint deliberately does not treat an already converted Order as a new Draft.
