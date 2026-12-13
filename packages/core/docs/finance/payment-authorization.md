# Company payment authorization

A Company payment session authorizes a placement before the payment provider can create a client secret. The authenticated Customer is the active Buyer performing that action; the Cart creator remains historical provenance.

Native plugin workflow discovery installs a guard on the public Payment module methods used by Medusa 2.23.1 payment workflows and callbacks. Personal carts and payments attached only to an order retain their native path. Company payment creation requires a server-side prepared checkout attempt, the same native collection/provider, the authorized amount/currency, and the verified current Buyer. A database compare-and-set claims the provider call once.

The server-only checkout attempt stores the Company, actual Customer and Buyer, stable placement key, financial candidate digest, native collection/session and the original extension receipts. Client Cart metadata and provider payloads never supply the actor. A webhook restores identity only through the durable attempt and its native session binding, then rechecks membership, candidate and current placement policy. Native provider context contains an opaque attempt reference and server idempotency key, not an actor supplied by a client.

A successful completion commits the original receipts to that order. It does not prepare a second reservation. Every receipt provider must remain available, including providers whose feature has been disabled. A missing provider blocks completion and retains the receipt. An already committed order can settle its original native payment without creating another placement authorization.

A potentially fundable session freezes financial Cart mutations. Updating client data on that same session is allowed; native amount/currency updates must still match the authorized Cart. Replacing or deleting the session requires reconciliation. A 3DS interruption keeps the same receipt and allows the same-session callback. A transport failure after the provider claim, unknown result, changed candidate, changed membership or missing receipt provider requires reconciliation; no timeout, workflow compensation, crash or TTL releases its reservations.

There is deliberately no universal automatic abandon release: a provider-specific adapter must establish cancellation/non-fundability and absence of an order before receipts can be compensated. Until that proof exists, the attempt and receipts remain retained. Do not retry an ambiguous provider creation as a new session.

## Server adapters, including Bank

Use `@mantajs/core/workflows`'s `createCompanyCartPaymentWorkflow` with the Customer authenticated by the Company Store boundary. It refreshes before freezing the candidate, attaches the native collection, prepares extension receipts, and invokes native session creation under the Cart lock. The Bank Company storefront must use this generic Company workflow; personal Bank sessions keep their dedicated native path. Existing Bank post-order settlement stays native.

A future trusted server adapter can use the typed `@mantajs/core/lib/company-payment-authorization` API: hold the raw Cart lock, authenticate the actual Customer and Company membership, refresh the native candidate and attach its collection, call `prepareCompanyPaymentAuthorization(container, checkedActor, providerId)`, then invoke the native creation inside `withCheckoutActor(checkedActor, container, invoke)`. Respect an existing session/ambiguous state; never call the provider independently or accept an actor/attempt/receipt from a client. Native Core plugin workflow discovery must be enabled for callbacks as well as requests.

Commercial acceptance of a draft quotation is separate from placement authorization. Supporting an eventual native Draft Order placement requires a resource-specific, server-calculated financial snapshot and durable key; do not manufacture a Cart or map draft acceptance to a financial approval.

Cart status adapters can call `readCompanyPaymentAuthorization(container, checkedActor)`. This authenticated, readonly helper returns the attempt state and actor/candidate/authority/provider match flags, with no receipt, actor identifier, secret or attempt key. `resume_available` describes those Core bindings only: the current extension placement policy must still allow the action. An existing mismatched or reconciliation attempt must block a fresh session. Approval can reuse its own hold by Cart/Company/Buyer and the exact candidate/policy, including its original budget period; a GET creates no second reservation.
