# Choose an integration path

[Reference](index.md) · [Adoption](adoption.md) · [Exact API](api.md) · [Exact extensions](extensions.md) · [Executable examples](use-cases.md)

This map points to the shared contract; fields, schemas and responses remain defined in API/extensions. IDs come from the target application’s responses. Do not reuse IDs from an example or another installation.

## Decide before coding

Write down four elements for the need: **expected outcome**, **actor** (buyer Customer, merchant User or authorized system), **account** (personal or a specific Company) and **commercial policy** (public, admission-based, pricing/promotion audiences). Then use the [adoption grid](adoption.md) to identify what belongs to Core, the application or an add-on.

| Need | Entry point to choose | Contract / example |
| --- | --- | --- |
| Personal purchase | Native Store routes without B2B markers; no artificial Company attachment. | [Native route effects](api.md), [personal/A/B](use-cases.md). |
| Apply for a Company from the Store | Authenticated native Customer: `POST /store/b2b/admission-requests` (or the historical `/store/b2b/me/companies` body). Default review returns only a pending request; merchant approval activates that authenticated applicant, who can then use the Company without an invitation. Immediate mode returns Company/Buyer; invitation-only refuses intake. | [Admission policy and lifecycle](admission.md), [first registration and checkout](use-cases.md). |
| Invite a colleague | An active Admin of the selected Company uses `POST /store/b2b/companies/:company_id/invitations`; the recipient signs in natively and explicitly accepts the private link. | [Team contracts](admission.md#company-team-in-the-storefront); [role assignment rules](guides/en/company-roles.md) apply. |
| Prepare a Company by merchant decision | Authorized User: `POST /admin/b2b/companies`, then `POST /admin/b2b/companies/:company_id/buyers` with an existing native Customer. | [Admin API](api.md), [quickstart](index.md). |
| Find the Customer’s accounts | Paginated `GET /store/b2b/me/companies`; choose a returned ID for the journey. | [API](api.md). |
| Buy for an existing Company | `/store/b2b/companies/:company_id` routes: products → cart → items → shipping → payment session → complete → Order detail. | [Complete Store journey](use-cases.md), [API](api.md) schemas. |
| Take over a colleague’s cart | `GET C/carts`, then cart routes under the same Company; the current actor must remain a member. `C` is the Company prefix above. | [Cart API](api.md), shared/revocation [use cases](use-cases.md). |
| Create a merchant order | `POST /admin/b2b/orders`; optional `customer_id`, explicit contact. This does not collect payment. | [Quickstart](index.md), [API](api.md). |
| Prepare an assigned Draft | `POST /admin/b2b/draft-orders`, then the adapted native edit/conversion cycle. Do not recreate a Draft engine. | [API](api.md), [native cycle](native-api.md). Bilateral negotiation requires an add-on. |
| Target a price or promotion | CompanyGroups + `/admin/b2b/price-lists/:id/audience` or `/admin/b2b/promotions/:id/audience`; explicitly choose groups and native rules. | [Audience API](api.md), [commercial context](overview.md), [use-case scenario](use-cases.md). |
| Add a custom Store route | Authorize the current Customer, then use `requireCompany` / `requireCart` / `readCompanyOrder` for the resource; retain scope at every step. | Signatures and example in [extensions](extensions.md), [security](security.md) checks. |
| Import or orchestrate in the backend | After User/system authorization: `createCompanyOrderWorkflow` or `createCompanyDraftOrderWorkflow` from `@mantajs/core/workflows`; current context through `getCompanyCommercialContext` if needed. | [Public workflows](extensions.md). Do not expose these primitives directly to the Store. |
| Refuse a purchase under a local rule | Register a `validatePurchase` extension in `options.extensions` (`@mantajs/core/extensions`); it can only refuse, under the checkout lock and before Order/Draft creation. | [Embedded contract and example](extensions.md#registration), including `validatePurchase`, configuration and refusal invariants readable offline. |
| Add a pricing/promotion attribute | `commercialContext` extension with declared `commercial_keys`; same value on pricing and promotion paths, never for B2C. | [Extension contract](extensions.md). |
| React to business changes | Medusa subscriber on `B2BEvents` (`b2b.company.*`, `b2b.buyer.*`, …), idempotent on `event_id`, after commit. | [Events](extensions.md#versioned-business-events). |
| Build a list or export | Existing B2B routes, or `selectCompanyOrders` / `selectCompanyCarts` after authorization; filter before count/pagination. | [Extensions](extensions.md), [operations](operations.md). |

## Minimum sequence for the outcome

1. Install the exact archive, align peers, migrate and start as described in [installation](installation.md). Prepare only the native resources the journey needs: region/currency, channel/key, product/stock, shipping/provider for checkout.
2. For the merchant journey, follow the [README](index.md): Company → Buyer → Order. For the default Store journey, follow the [Store example](use-cases.md): application → merchant review → invitation acceptance → Company catalog → Cart → shipping/payment → Order. If membership already exists, start with `GET /store/b2b/me/companies`; do not recreate the account.
3. Verify Order details and native effects, then third-party, other-Company and revocation refusals with a retained token. Also verify the native personal path and affected lists/exports.
4. Add only the requested policy or extension. Replay its direct access, lists, mutations, payments and exports; checking the screen alone does not close competing APIs.

A cart can be created without final contact details. Explicitly enter the receiving email and shipping phone before session/finalization; the signed-in Customer is not the default contact. For merchant creation without `customer_id`, preserve the absence of Customer and verify transaction contact details.

## Pitfalls

- **Contact ≠ Customer**: do not create an artificial person for an inbox or infer permissions from an email.
- **CompanyGroup ≠ permission**: a commercial audience grants no access to other accounts; no universal “Company > group > public” priority is added.
- **Sales channel ≠ authorization**: a key covering a channel proves neither membership nor reseller admission. A private policy also covers native routes and Store Company registration.
- **Starter ≠ Core option**: keep `options: {}`, or `{ extensions: [...] }` to register extensions. The five recipe names and their application flags are not Core parameters.
- **Extension ≠ authorization**: an extension can only refuse; it grants neither access nor benefits. Direct service CRUD writes remain privileged and emit no business event: use business methods.
- **Helper ≠ universal guard**: `getCompanyCommercialContext`, `getCart`, selections and CRUD are privileged. Omitting `customer_id` on reads that allow it reserves the call for an already authorized backend; do not inject an arbitrary identity from the client body.
- **Pagination ≠ global ID collection**: use bounded selectors and their filters before pagination/count. Do not collect `companyOrderIds()` to feed a list and then filter a page in memory; do not share a global ID list across accounts.
- **Provenance ≠ current permissions**: an Order creator or initiator grants no access after revocation; a colleague taking over does not erase provenance. A native `customer_id` filter does not mean “placement actor”.

Compile imports from the installed package and reread [compatibility](compatibility.md) before announcing the outcome. Any help required outside the embedded reference is a documentation defect to record, not an endpoint to invent.
