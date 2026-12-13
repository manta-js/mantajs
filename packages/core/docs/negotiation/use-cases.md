# Synthetic integration recipes

Prepare an isolated [configured application](installation.md), active Company/Buyer, Company addresses, merchant User and purchasable products. Use returned IDs and test providers. These are verification requirements, not a current-edition qualification claim.

<a id="demande-depuis-panier-transféré"></a>
## Request from a transferred Cart

Enable customer initiation. Read transfer preview with a Customer session and retain fingerprint. Persist an idempotency key before POST; verify one record/message and an identical replay. During 202 retain the Cart pointer and resume status; after success clear only the matching source pointer. Verify the source is unpurchasable and a distinct new Cart remains editable. The legacy RFQ copy API leaves its source independent; see [API](api.md).

<a id="proposition-marchande"></a>
## Merchant offer and pending editor

Create a Company preparation in Draft orders and verify it is absent from Store. Complete contact/shipping and use Make available/share to publish that same draft. If Payment Options is installed, configure Company terms. Discuss/request changes, save a new revision and republish; Store must retain the previous public snapshot without seeing private terms.

Open Items on a published offer without entering data, cancel and reload both Admin/Store: status, revision, expiry and snapshot must be unchanged and the observed revision remains acceptable. Repeat with pending item, promotion and shipping changes followed by Cancel. While pending/requested changes exist, confirmation must refuse before financial effects. After committing an edit, the resulting private revision requires publication; reopening/cancelling must not republish it.

<a id="refus-et-protections"></a>
## Rejection, retained cancellation and payment

Reject as Buyer and verify no conversion. Separately cancel RFQs in requested, prepared draft, published and changes_requested states, including expired requests; verify terminal cancelled status, closed follow-up and preserved source Cart, draft, history and public document. Attempt edit/publish/confirm and stale revisions; they must fail. Reload and filter cancelled records in both Admins.

Accept a published offer with `/accept` and verify `order:null`, unchanged native Draft state and no payment or quota reservation. Replay that agreement without changing its original signatory/date. Separately place the accepted offer with `/confirm` under the current Buyer’s role and authorization; the same native Draft ID becomes Order. Check the separate Payment badge against native Order: Authorized is not Paid; native captured means Paid, partial/refunded states remain distinct and an unreadable status is Unavailable. This uses native test collections, not a claim about real PSP settlement. Replay confirmation without a second Order.

Retry reads/writes as a different Company's Buyer and a revoked Buyer. Try direct native conversion/deletion of a bound draft. Do not reopen a transferred Cart after refusal/cancellation. Stop only recipe-owned resources and retain sanitized evidence.

## Shared negotiation panels

![Shared negotiation panels in the integrated Medusa Admin](images/admin.png)

Historical illustration captured on Medusa 2.23.0 with synthetic data: the same native draft was created, edited and published through the Admin, revision 1, quantity 2, EUR 160. It illustrates the facade/engine separation and does not qualify Core 1.0.5 or show its new cancellation/payment controls.
