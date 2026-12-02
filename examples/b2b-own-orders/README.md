# Own orders inside a company

This consumer defines **own orders** as `OrderContext.customer_id`: the Customer who initiated the purchase. A colleague who later finalized a shared cart is recorded separately in `placed_by_actor_id` and does not become that initiator. Merchant-created Orders without a Customer initiator are absent from this particular personal history. Company ownership and all financial records remain native.

Install Core 0.2.0 and its documented compatibility patch, copy this example's `src` into the Medusa application, and merge its middleware entries into the application's `src/api/middlewares.ts`. Do not stack this example with another history replacement without reconciling their restrictions.

The filesystem API routes provide:

- `GET /store/own-b2b/companies/:company_id/orders`
- `GET /store/own-b2b/companies/:company_id/orders/:order_id`
- `GET /store/own-b2b/companies/:company_id/orders/export`

The export returns the same paginated JSON selection as the list. A full export iterates its pages; it is not a first-page CSV pretending to contain everything.

The server authenticates the current Customer and verifies current Buyer access, then selects immutable initiator IDs from `OrderContext`. It intersects those IDs with Core's Company selection before native pagination/count. A client-supplied `customer_id` cannot replace that scope. This intentionally does not infer authorship from the current native Order `customer_id`, email, metadata, CompanyGroup or placing actor.

The old shared history and export are refused. Existing Core Order detail routes receive the same initiator check; future mutation descendants match the guard as well. The new detail route checks before reading. Personal native `/store/orders` continues to work, and Core's native guard still refuses direct Store access to B2B Orders. Merchant Admin access remains merchant-wide: this example does not create a merchant RBAC policy.

Every additional custom download, notification or reporting route that exposes these Orders must apply this same policy. Trusted backend calls to native services are privileged and not automatically restricted by HTTP middleware.

Repository tests exercise the initiator predicates, author-filter handling and routing decisions. The public-export smoke loads the packaged API surface. Neither is an HTTP/database/runtime checkout proof; run integration tests after installing the consumer.
