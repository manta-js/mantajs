# Reproducible use cases

Prepare synthetic Company A with one active Buyer A, Company B with Buyer B, a region/currency, a sales channel and a stocked purchasable variant. Use independent authenticated Customer sessions and a merchant session. Configure native shipping/tax/payment providers as required by your chosen checkout.

Buyer A adds products to a Company A cart, reads the quote/transfer preview, supplies a message and submits a quote request using one idempotency key. The merchant opens Quote requests, responds using the same negotiation ID, publishes a revision, and Buyer A accepts the observed version. Verify one native order and one commercial dossier. Buyer B must fail to read or accept it.

Also test client rejection, merchant rejection, expired revision, lost response/retry and concurrent edits. A failed stale confirmation must create no second order. Enabling or disabling initiation must not rewrite existing negotiation statuses.

Composition checks: Core only has carts/drafts; Core 1.0.4 + this facade has only this business menu; add the other facade and both menus share one service/tables. Final release evidence must exercise real archives and APIs, not just mocked service objects. Tear down synthetic data only in the isolated test database.


Record the original native Order ID before publication. After first publication, request a change, edit through the supported native facade with the observed revision, save native edits and publish again. The new publication revision must differ; a customer accepting the old revision must fail. Accept the latest revision once, retry the same confirmation after simulating a lost response and assert the native Order ID remains the original ID, is no longer a draft and has only one effective conversion/reservation set. A rejected proposal remains a commercial dossier; rejection does not create another Order.

Generate PDF/XLSX only after a merchant publication. Start a private revision and regenerate the last publication: its file ID/content remains tied to the historical publication, not new working prices or notes. Buyer B and a revoked Buyer A must fail document list/download with their existing sessions. The print projection returns JSON; a browser print dialog and Documents provider generation are distinct paths. The UI export action is available only for published document sources, not private preparation.

Enabling optional offer-delivery requires its module and a native Notification provider. Publication alone sends nothing. Explicit offer delivery uses revision/channel=email and its own idempotency key; inspect submitted versus actual delivery separately. The built-in English/French renderer also has quotation.requested, offer.accepted and negotiation.closed templates; those three are not automatic sends. Obtain brand/domain from trusted host configuration.


For explicit RFQ hold, read the Company cart transfer preview, use its current fingerprint, then POST cart-transfers with cart_id,intent=quote,expected_fingerprint,message and a fresh Idempotency-Key. Expect201(first),200(identical replay),202(in-progress recovery); changing the body under the same key fails. A transferred cart refuses buyer mutations while the negotiation continues. The legacy POST quotes copy does not silently adopt this hold contract. A message is public in the dossier; merchant notes are private and must not appear in Store or documents.

## Published quotation revision

![Published quotation revision in the integrated Medusa Admin](images/admin.png)

A customer submitted this request from a Company cart. The merchant edited the native draft to quantity 2, preserved the customer’s shipping selection and published revision 2 at EUR 160 through the real Admin UI. The same browser scenario then accepted it as the customer and verified the same native Order ID. Captured on Medusa 2.23.0 with synthetic data; local payment providers do not qualify a real PSP.

The Admin has no quote-request creation form: a buyer initiates the request through the Company cart API. The initial request snapshot can already be printed, with request labels; this does not assert a merchant publication. After publication, printing uses the last published snapshot, including while a private revision is being prepared.


## Cancellation, Cancel and payment checks

Cancel a customer request from requested, prepared draft, published and changes_requested, including expiry; reload and filter cancelled. Its draft/source/history remain, while edit/publish/confirm are refused. Repeat as authorized Buyer and after Company revocation. Open Items on a published offer, cancel without changes and verify its original revision remains acceptable after native pending state ends. Save a private revision, reopen/Cancel and verify it stays private. Compare the Payment badge with the linked native Order through authorization, capture, partial capture/refund and unavailable reads. These are current-candidate checks, not inherited historical evidence.


## Read customer change requests before editing

When the buyer requests changes to a published offer, open its Admin detail before editing. The Customer requested changes card displays the recorded message above Publication, including line breaks as plain escaped text. This applies to Quote requests and Sales proposals. Verify the message is readable, then select Edit offer, save the private revision and publish the revised terms. An empty or malformed non-string value creates no feedback card; no HTML from a buyer message is interpreted. The recorded request belongs to the existing negotiation, not a new order or private merchant note.
