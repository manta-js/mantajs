# Reproducible use cases

Prepare synthetic Company A with one active Buyer A, Company B with Buyer B, a region/currency, a sales channel and a stocked purchasable variant. Use independent authenticated Customer sessions and a merchant session. Configure native shipping/tax/payment providers as required by your chosen checkout.

The merchant creates a native Company A draft and edits it using the native draft editor. It stays private and absent from Sales proposals until publication. Open Sales proposals after making it available, modify/publish a revision, and let Buyer A accept that current revision. Verify conversion keeps the native draft ID. Buyer B and a revoked Buyer A session must be refused.

Also test client rejection, merchant withdrawal, expired revision, lost response/retry and concurrent edits. A failed stale confirmation must create no second order. Enabling or disabling initiation must not rewrite existing negotiation statuses.

Composition checks: Core only has carts/drafts; Core 1.0.4 + this facade has only this business menu; add the other facade and both menus share one service/tables. Final release evidence must exercise real archives and APIs, not just mocked service objects. Tear down synthetic data only in the isolated test database.


Record the original native Order ID before publication. After first publication, request a change, edit through the supported native facade with the observed revision, save native edits and publish again. The new publication revision must differ; a customer accepting the old revision must fail. Accept the latest revision once, retry the same confirmation after simulating a lost response and assert the native Order ID remains the original ID, is no longer a draft and has only one effective conversion/reservation set. A rejected proposal remains a commercial dossier; rejection does not create another Order.

Generate PDF/XLSX only after a merchant publication. Start a private revision and regenerate the last publication: its file ID/content remains tied to the historical publication, not new working prices or notes. Buyer B and a revoked Buyer A must fail document list/download with their existing sessions. The print projection returns JSON; a browser print dialog and Documents provider generation are distinct paths. The UI export action is available only for published document sources, not private preparation.

Enabling optional offer-delivery requires its module and a native Notification provider. Publication alone sends nothing. Explicit offer delivery uses revision/channel=email and its own idempotency key; inspect submitted versus actual delivery separately. The built-in English/French renderer also has quotation.requested, offer.accepted and negotiation.closed templates; those three are not automatic sends. Obtain brand/domain from trusted host configuration.


Merchant initiation starts with an existing Core Company draft (native Draft orders or the Core cart-to-draft operation). Sales Proposals has no supported creation path without first creating that native private draft. Before publication, assert no Store visibility, no offer email and no published export. Core cart copy leaves the source purchasable; transfer commits its terminal hold. Do not infer a freeze from a legacy quote-copy request. Use the engine transfer preview/fingerprint protocol for an explicit RFQ hold.

## Offer documents and conversation

![Offer documents and conversation in the integrated Medusa Admin](images/admin.png)

This native Sales Proposal is the same draft created, edited and published through the real Admin UI in the creation/share scenario: revision 1, quantity 2 and EUR 160. The screenshot re-reads that published record; it was not published by an API fixture. The shared engine supplies its revision and document behavior through the Sales Proposals facade and adds no separate menu. Captured on Medusa 2.23.0 with synthetic data.


## Cancellation, Cancel and payment checks

Cancel a customer request from requested, prepared draft, published and changes_requested, including expiry; reload and filter cancelled. Its draft/source/history remain, while edit/publish/confirm are refused. Repeat as authorized Buyer and after Company revocation. Open Items on a published offer, cancel without changes and verify its original revision remains acceptable after native pending state ends. Save a private revision, reopen/Cancel and verify it stays private. Compare the Payment badge with the linked native Order through authorization, capture, partial capture/refund and unavailable reads. These are current-candidate checks, not inherited historical evidence.


## Read customer change requests before editing

When the buyer requests changes to a published offer, open its Admin detail before editing. The Customer requested changes card displays the recorded message above Publication, including line breaks as plain escaped text. This applies to Quote requests and Sales proposals. Verify the message is readable, then select Edit offer, save the private revision and publish the revised terms. An empty or malformed non-string value creates no feedback card; no HTML from a buyer message is interpreted. The recorded request belongs to the existing negotiation, not a new order or private merchant note.
