# Try professional commerce

The full Manta application includes synthetic professional commerce examples. Use a disposable development database and the application setup workflow. To replay the Company fixtures and extension seed after setup, run `npm run seed:demo --workspace apps/backend`. The command explicitly enables the nonproduction demo seed; it refuses production. It does not initialize an arbitrary merchant database.

## Companies and prices

Northstar Sports and Summit Outdoor share a sports catalogue. Each Company has its own native EUR price list. The initial Pace Training Tee prices are EUR26 for Northstar, EUR20.80 for Summit and EUR39 for a personal purchase. Skyline Runner White uses the provided shoe image. Product handles remain stable so integrations can identify the examples.

A professional merchandise minimum of EUR75 applies. The training tee also requires three units, aggregated across its variants. Three Northstar tees reach EUR78; Summit needs four to reach EUR83.20. Native totals, tax, shipping and later merchant changes remain authoritative.

## Credit and bank transfer

Northstar starts with EUR50 of Company Credit, recorded through the ledger workflow. Select the credit explicitly before preparing the Bank payment session. Eligible amounts left after credit remain payable through the chosen payment provider.

The Bank provider is added to the demo region when registered and enabled. Newly created settings include **fictitious instructions** and require a synthetic PDF, PNG or JPEG proof. Never send real money to an example account.

The buyer submits the proof. The merchant reviews it, then separately records funds actually received. An accepted proof does not capture payment. Partial receipts reduce the remaining balance; the configured order/preparation policy still applies. Read the separate proof, receipt and preparation states rather than treating an uploaded file as a paid order.

## Documents

The Company catalogue offers a PDF or Excel line sheet using the Company's current native calculated prices. The application adds its templates, guarded routes and private downloads. A job may be queued or running before its file is ready. Reloading retains the same admitted request; a failed connection does not justify creating a duplicate job.

On an Admin order, the Documents widget generates a packing slip for an actual fulfillment. Company orders use the application’s `/admin/b2b/orders/:order_id` document routes; personal orders use `/admin/orders/:order_id`. Core checks the order segment on the server, and both routes retain merchant authentication and Order read permissions. It uses that fulfillment's quantities and preserves the generated snapshot on replay. A packing slip does not mark a shipment as sent or delivered. These examples are not fiscal invoices or tax certifications.

Buyers can read packing slips shared with their Company from the order details. The application checks both Company membership and order ownership before listing or downloading. Internal merchant documents are excluded before pagination. A cancelled or unavailable source fulfillment is labelled explicitly; the original packing slip remains a historical snapshot. Buyer access does not permit generating a fulfillment document.

The local storage configuration uses authenticated private downloads. The generic Documents interface hides temporary private link actions for this configuration; public document links are independent. If you select another storage provider, enable private download links only when that provider supplies working, appropriately scoped links.

Documents and Bank have generic operational settings. Company Credit and negotiation settings belong to professional commerce. Composition is configured in code and requires a rebuild. Access to Company files is rechecked when listing, generating and downloading. A known document ID does not grant access.

## Replay and storage

The seed identifies owned fixtures, refuses collisions and preserves merchant Bank settings and price-list edits. It never tops up credit already spent. An existing demo catalogue retains its existing presentation; use a new disposable database to see a newly revised dataset. Private `.starter/` manifests record identifiers and initial amounts, not current commercial offers.

Local private files live outside the public upload directory and disposable server build. For a production deployment, configure storage and backups for the hosting environment. The EUR examples do not implement currency conversion or qualify international tax rules.
