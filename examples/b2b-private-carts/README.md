# Private carts inside a company

This consumer changes cart visibility to **company + cart creator**. Company ownership, price audiences, addresses and order history remain unchanged. It does not create a role or sharing setting in Core.

Install Manta Core 0.2.0 and its documented Medusa 2.22.2 compatibility patch. Copy the example `src` into a Medusa application, merging the `routes` entries from `src/middlewares.ts` into the application's `src/api/middlewares.ts`. Do not replace the application's other middleware registrations. The filesystem route under `src/api` registers `GET /store/private-b2b/companies/:company_id/carts`.

The custom list authenticates the current Customer, checks their current Buyer membership, selects that creator's `CartContext` IDs, then calls the public `selectCompanyCarts` helper. The native database filters the intersection before pagination and count. It never fetches a shared page and filters it in the browser.

`POST /store/b2b/companies/:company_id/carts` remains the Core creation route. Core records the current Customer as the creator. Existing detail and mutation routes remain in use, including line changes, shipping, promotions, payment sessions and completion, but the additional middleware checks creator ownership before every one. The old shared **GET list** is explicitly refused. Personal `/store/carts` routes continue normally; Core still blocks direct native access to business carts.

The creator is read from `CartContext.customer_id`, not from metadata or a current native Customer association. Revoking the creator's Buyer membership disables access even if that same Customer owns the cart. This extension does not automatically transfer the cart to a replacement employee.

These files are consumer code, not a plugin activated by a setting. They are intended to be installed **alone**, rather than stacked with the department cart example. Merchant Admin access is unchanged. Other application routes or trusted backend code that expose carts must reuse `guardPrivateCart` or an equivalent check.

The repository's extension tests exercise predicates and middleware routing decisions. They are not a database, HTTP, checkout, tarball or concurrency certification of this consumer. Run those checks in the integrating application after copying it.
