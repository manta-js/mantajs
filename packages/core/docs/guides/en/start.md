# Start with Core 1.0.3

Core installs into a working Medusa application; Medusa 2.23.1 is supported. Core adds Company purchasing accounts while preserving personal Customer shopping. Active Buyers in the same Company share its carts, addresses and order history.

1. Decide whether this sharing model fits in [adoption](../../adoption.md).
2. Install `@mantajs/core@1.0.3`, register it in Medusa, migrate a test database and build the native Admin using [installation](../../installation.md).
3. Prepare the region/currency, catalogue/prices/stock, shipping/payment, then create a Company and link an existing Customer. Follow the [README first journey](../../../README.md#place-the-first-company-order) to place an order from the Admin; then connect the storefront using the [Store recipe](../../use-cases.md).
4. Check isolation between personal purchases, Company A and Company B, then colleague access and revocation, persistent order attribution and the current placement actor.

The native Admin already displays Core’s Company pages. Dashboard 1.0.3 is an optional navigation shell. Your application still owns storefront UI, admission policy, authentication, payment/tax/shipping providers and deployment.

CompanyGroups are commercial audiences, not parent/subsidiary permissions. Quotation, Sales Proposals, Documents and other add-ons have separate contracts and qualification; installing Core does not include them. Interrupted Cart→Draft creation can require operational reconciliation, with no automatic repair.

Read [API](../../api.md), [extensions](../../extensions.md), [operations](../../operations.md) and [compatibility](../../compatibility.md). The final archive receipt, rather than this guide, determines release qualification.
