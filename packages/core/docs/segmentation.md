# Admin segmentation: B2C and B2B

[HTTP reference](api.md) · [Route inventory](routes.md) · [Security](security.md)

The Core splits the merchant Admin on the server. Native Medusa Admin routes serve the B2C segment. Routes under `/admin/b2b` serve Company orders and Buyers. The split depends only on the requested path and on the database. No header, query parameter or body field can widen it. A dashboard does not need to filter anything on the client.

Every segmented route keeps the native validation, the native `authorize()` permissions and the native workflows. The B2B prefix reuses the native handler unchanged. It sits behind the native validators and adds a guard that admits Company records only.

## Segments

| Resource | Native route serves | `/admin/b2b` route serves |
| --- | --- | --- |
| Order, draft order, order edit | Orders without a Company attribution | Orders with a Company attribution |
| Customer | B2C customers | Buyers: customers linked to at least one Company, active or revoked |
| Return, claim, exchange, order change | Records whose order is personal | Records whose order is a Company order |
| Payment, payment collection | Records without a Company order, including cart collections | Records reached through a Company order |
| Fulfillment | Every operation, for personal orders | Cancellation only, for Company orders |
| Price list, promotion | Audience `b2c` or both | Audience `b2b` or both |
| Customer group | B2C groupings; B2C members only | No B2B mirror: use Company groups |

A customer belongs to B2C when it has no Buyer link, or when it has at least one non-draft personal order. A Buyer who also buys personally therefore appears in both segments. This rule is fixed in V1.

## Rules shared by every segmented route

- Filters apply before counts, pagination, search and exports. A forged filter only narrows the segment. The native search `q` stays a top-level filter, so a search without match returns an empty page with its count. For example, `?id=<company order>` on the native route returns an empty page.
- A direct ID outside the segment answers 404 with the native message. This covers details, sub-resources and actions. The guard runs before native middlewares, so no side effect happens.
- Path matching ignores case, as Express routing does.
- Responses are `Cache-Control: private, no-store`.
- Collection routes such as `/export` and `/payment-providers` are not treated as record IDs.

## Orders and order flows

`/admin/b2b/orders` and `/admin/b2b/draft-orders` are documented in the [HTTP reference](api.md). `GET /admin/b2b/orders` keeps the Core page size: `limit` 1–100, so `limit=101` answers 400. The native `GET /admin/orders` keeps its own limits. In the B2B list and detail, `order.company.id` is the attributed Company ID and `order.company.name` the legal name captured at placement. Each order flow family is classified as follows.

The B2B list serves confirmed orders and the draft list serves drafts only. Like the native order reader, `GET` and `HEAD` on `/admin/b2b/orders/:id` and its sub-resources (`preview`, `changes`, `line-items`, `shipping-options`, `context`) also reach an attributed Company draft: the native draft detail reads the draft through `sdk.admin.order.retrieve` and the order preview. Every other method on `/admin/b2b/orders/:id` and `/admin/b2b/order-edits/:id` answers 404 for a draft, so draft writes stay on `/admin/b2b/draft-orders` and its provenance validators. A personal or pending draft answers 404 on reads too, and native routes still hide Company drafts.

| Family | Class | Notes |
| --- | --- | --- |
| `/payments/payment-providers` | Common | Not a record. |
| `returns`, `claims`, `exchanges`, `order-changes`, `order-edits`, `payments`, `payment-collections` | Guarded native + B2B mirror | Lists, details, actions and sub-resources exist on both prefixes. |
| `fulfillments` | Guarded native + B2B cancellation | Creation and shipment go through the order routes. `/admin/b2b/fulfillments/:id/cancel` is the only mirror. |

A record follows its order. Payments and payment collections follow the `order_payment_collection` link. Claims and exchanges confirm through the order payment collection workflow, which writes that same link, and Medusa does not provision claim or exchange payment collection tables. Fulfillments follow both order and return fulfillment links. A creation whose validated body names an `order_id` follows the order. The native route refuses a Company order. The B2B route requires an attributed confirmed one, so a B2B creation without `order_id`, or naming a Company draft, answers 404. Order edits are addressed by their order ID.

Reservations follow their order line. A reservation whose `line_item_id` belongs to a Company order, attributed or pending its placement, is left out of `GET /admin/reservations` and answers 404 on `/admin/reservations/:id`. `POST /admin/reservations` naming such a line answers 404. Reservations without a line item or on a personal order keep the native behaviour.

Company drafts are written through `/admin/b2b/draft-orders` only. On the B2B flow prefixes (`returns`, `claims`, `exchanges`, `order-changes`, `order-edits`, `payments`, `payment-collections`, `fulfillments`), `GET` and `HEAD` still reach the records of an attributed Company draft, so the native draft detail and the flow lists keep working. Every other method on such a record, for example `POST /admin/b2b/payment-collections/:id/mark-as-paid` or `POST /admin/b2b/order-changes/:id`, answers 404, like a creation naming the draft. The rule reads the path, the method and the database only: no query parameter, header or body field widens it. Records of confirmed Company orders keep every method. Cart payment collections have no order and stay native.

### Durable Company origin

Native order creation commits the order before the Company attribution exists. The Company checkout, the B2B order creation and the Company draft creation therefore write a placement in the Core table `b2b_order_placement` first, bound to the Company and the customer, and name it in the order metadata `b2b_placement`. The attribution transaction then binds the placement to its order through `order_id`, under a lock on the placement. Binding is idempotent for the same order. A partial unique index allows one live placement per order. The placement stays live after success: it is the durable Company origin of the order.

- Native routes treat an order as personal only when it has no live attribution and no live placement. A placement counts when it is bound to the order by `order_id`, or, before binding, when the order names it in `metadata.b2b_placement` for the same customer. Metadata alone never classifies an order: without a matching live placement, the key is ignored.
- `/admin/b2b` routes require the attribution. An order whose attribution is not yet written is hidden from both prefixes for that window.
- A failed creation compensates in reverse order. The bound placement keeps the order out of the personal segment while the attribution is removed, and it is soft-deleted only after the native order deletion.
- Company drafts follow the same rule. After the native draft creation, the workflow confirms that the attribution exists and that the placement is bound to the draft; otherwise it fails and compensates. A converted draft keeps its order ID, so its origin carries over.
- The same rule drives native order lists, details, search, exports, order flow records, the store order history and the B2C customer rule. A Buyer-only customer whose first Company order is pending does not become B2C.
- Migration `Migration20261118160000` adds `order_id` and its index. Placements left by earlier versions have no `order_id` and still match through `metadata.b2b_placement`.

### Company provenance

The attribution, the placement and the `b2b_*` order metadata are written only by Core workflows. Native and B2B Admin writes on orders and draft orders (`POST /admin/orders`, `/admin/draft-orders`, their `/:id` updates and the `/admin/b2b` mirrors) answer 400 `Company provenance is managed by the B2B API` when:

- `additional_data` carries a `b2b` or `b2b_*` key;
- `metadata` adds or changes a `b2b` or `b2b_*` key.

An unchanged managed key may be sent back. A managed key omitted from a `metadata` replacement is carried over. Other metadata keys and native fields stay editable. Generic workflow runs whose input carries such a key in `additional_data` or `metadata` answer the same 400. The check runs before the native handler, so a rejected request writes nothing.

### Generic workflow HTTP runner

`POST /admin/workflows-executions/:workflow_id/run` and the step continuations `.../steps/success` and `.../steps/failure` answer 403 for two exact lists of workflow IDs, before any input is read:

- the suite policy workflows, which take actor, Company or policy input from their dedicated routes: the Core `b2b-*` workflows, `company-bank-cart`, `bank-complete-cart`, `b2b-confirm-proposition` and the `consignment-*` workflows;
- every native workflow registered by `createWorkflow` in the pinned Medusa 2.25.2 package graph (349 IDs in the source registry; static inventory, including Cloud and migration scripts), whatever its name: cart lines and tax lines, reservations, shipments, links (`create-link`, `dismiss-link`…), drafts, orders and flows. These primitives carry no segment policy themselves; their scoped Admin routes apply it. For example, a generic `dismiss-link` run on `order_fulfillment` would otherwise move a Company fulfillment into the native segment.

The native list is a generated, reviewed registry (`src/lib/native-workflow-ids.ts` in the source repository), not a name pattern. A Medusa upgrade must regenerate it and rerun its test. One reviewed exception keeps the generic runner: `import-products` and `import-products-as-chunks`, which the native product import drives through `/run` and the step continuations. Matching is exact on the decoded, case-insensitive ID, so `remove-item-order edit-action` and percent-encoded IDs are covered. Other IDs keep the generic runner only when their actual SDK registration has no schedule, `custom-order` included; their plugin owns the HTTP policy. Scheduled registrations are refused using their decoded, case-preserved ID, independently of the case-insensitive static lists. A `job-` prefix alone does not establish a schedule. A custom workflow input carrying a `b2b_*` key still answers the 400 above.

Reads (`GET /admin/workflows-executions` and `/:id`, `/subscribe`) are unchanged. They are cross-space Admin access: a stored execution of a Company workflow keeps its input and context. Core defines no B2C-only Admin role; an application that adds one must also restrict these reads.

Backend invocations such as `workflow(container).run()` are not HTTP and are not filtered. An application route, subscriber or custom workflow that calls a native commerce workflow on an order, draft or flow record must apply the Company or personal segment itself, as the Core adapters do.

Payment plugin policies keep their scope: `/admin/orders/*` and `/admin/b2b/orders/*`. The native `/admin/fulfillments` creation route is not an order route, so these policies do not apply to it. It only reaches personal orders.

## Customers, Buyers and pickers

- `GET /admin/customers` and its detail, sub-resource and action routes serve B2C customers. Buyer-only customers answer 404.
- A customer read with `orders` in `fields` expands personal orders on native routes and Company orders on `/admin/b2b/buyers`. `groups.customers` expands B2C members. These relations are read in separate queries, so the customer count, pagination, identity fields and metadata stay native.
- `GET /admin/b2b/buyers` returns `{customers, count, offset, limit}`. Each customer carries `b2b_companies: [{buyer_id, company_id, name, status, active, role}]`, active links first.
- An address detail, update or delete answers 404 under any customer other than its own, on both prefixes, before the native handler.
- `GET /admin/b2b/buyers/:id` returns `{customer}` with the same `b2b_companies` links. The optional `role` belongs to each membership. A Buyer can be an `admin` in one Company and a `member` in another. If the role is missing or unknown, the API omits it and the Buyer profile displays a dash. Buyers are created through a Company and cannot be deleted from this prefix.
- `GET /admin/b2b/companies/:company_id/buyer-candidates` feeds the picker that attaches a Buyer to a Company. It runs the native `GET /admin/customers` query validation and requires `customer` read. It returns `{customers, count, offset, limit}` with `b2b_companies`. B2C customers and Buyers of other Companies are included. Active Buyers of this Company are excluded before count and pagination. An unknown Company answers 404. Attach the selected customer with `POST /admin/b2b/companies/:company_id/buyers` and the strict body `{customer_id}`.
- The Company order and draft pickers list the Company's Buyers with `GET /admin/b2b/companies/:company_id/buyers`.

## Customer groups

Customer groups remain B2C groupings. Company groups carry B2B audiences; see [groups and audiences](api.md).

- Adding a Buyer-only customer to a customer group answers 400.
- Group reads (`GET /admin/customer-groups` and `/:id`, with `*customers` in `fields`) expand B2C members only. Writes that return a group apply the same rule. Members are read in a separate database query that carries the B2C filter, so the group count and pagination stay native and a group without B2C member stays listed. Members' `orders` expand personal orders. Paths that cross from those orders to other customers answer 400; see [Relation fields](#relation-fields).
- A customer linked before segmentation stays a member in the database. It is hidden from reads and can still be removed with `POST /admin/customer-groups/:id/customers {remove: [...]}`.

## Price lists and promotions

The audience comes from three managed native rules: `company_id`, `company_group_ids` and `commerce_type`.

| Rules on the resource | Audience |
| --- | --- |
| A `company_id` or `company_group_ids` rule | B2B only |
| No Company rule, `commerce_type` contains `b2b` and/or `b2c` | The listed channels |
| No managed rule | Both channels, inherited by native and B2B routes |

- A native list, detail or action outside the audience answers 404. The same holds for the B2B prefix.
- `/admin/b2b/{price-lists,promotions}/:id/audience` stays reachable on the B2B prefix, so a resource can be moved between channels.
- Managed attributes can only change through the audience API. A native or B2B creation, update or rule batch that names them answers 400.
- A rules update keeps the existing managed rules.
- A creation targets the channel of its prefix. `POST /admin/price-lists` and `POST /admin/promotions` add `commerce_type: [b2c]`, so the new resource is hidden from the B2B routes. `POST /admin/b2b/price-lists` and `POST /admin/b2b/promotions` add `commerce_type: [b2b]`, so it is hidden from the native routes. Both run the native validation and workflow.
- Updates never add a channel. A resource created before this rule, without a managed rule, stays shared until the audience API retargets it.

## Campaigns

Campaign context is persisted separately from native Campaign data. Campaigns created through `/admin/b2b/campaigns` remain B2B when empty; native `/admin/campaigns` creates B2C campaigns. Lists, details, updates, deletion and associations enforce the route context before native operations. Existing campaigns are classified from their promotions when no context has been recorded; mixed historical campaigns are not reassigned automatically and display a warning.

A B2B campaign accepts only unattached, business-only promotions. A shared B2C/B2B promotion cannot join a B2B campaign because its native budget would otherwise cross purchase contexts. Removing a promotion requires that it belongs to the selected campaign. Retargeting through the audience API must also preserve compatible campaign membership. Ordinary campaign budget/date editing remains native; Company targeting belongs to each promotion and is not inherited from the campaign.

Direct promotion `campaign`/`campaign.budget` and campaign `promotions`/`promotions.application_method` projections are scoped. Recursive or inverse commerce relations are refused before queries; selecting fewer identity fields cannot widen access. Rule batches may update/delete only rules owned by the selected promotion and the selected rule type (ordinary, target or buy). Ambiguous shared rules are refused rather than modifying another promotion or rule family.

## Exports

Native exports run in background workflows. Their stored input must not carry a raw SQL predicate, because such keys are single use.

- `POST /admin/orders/export` and `POST /admin/b2b/orders/export` run the workflow `b2b-export-scoped-orders`. Its stored input keeps an attribution descriptor (`personal` or `company`). The predicate is rebuilt at each database call. The CSV columns, file and `feed` notification match the native Order export.
- `POST /admin/customers/export` runs the workflow `b2b-export-scoped-customers` in place of the native one. It keeps the native query validation, the body `{format?: "csv" | "json", batch_size?}` and the answer `202 {transaction_id}`. The format defaults to `json`; a `batch_size` that is not a positive number answers 400. The B2C segment is resolved at request time, intersected with the validated filters, and pinned as customer IDs. The workflow applies the segment again when it runs, so a customer who left it in between is not exported. Expanded `orders` are personal orders only. The default fields, file, failure and success notifications (`feed` channel, `admin-ui` template) match the native Customer export.
- The customer workflow exposes the hook `customerDataExport`, like the native `export-customers` workflow. Its input is `{customer_ids, filter}`. Its result maps a customer ID to extra columns, `{[customer_id]: {[column]: value}}`, merged into that customer's record. A module that adds data to the native Customer export registers the same handler on `exportScopedCustomersWorkflow.hooks.customerDataExport`, otherwise its columns are missing from the scoped file.

## Global search

The native `GET /admin/search` serves the B2C segment. `GET /admin/b2b/search` serves the B2B segment for orders, buyers, price lists and promotions. Companies are searched from the Companies list; Core does not add a Company entity to native global search. The B2B dashboard sends its whole global search to `/admin/b2b/search`, so both routes accept the same entities. Both reuse the native query validator and authentication. They return the native shape `{results: [{entity, data, count, offset, limit}]}` with `Cache-Control: private, no-store`.

- Orders, customers, price lists and promotions are read by Core through `query.graph` with the segment predicate, so the filter applies before count and pagination. This holds when the Search Module has an index for these entities: their index is never read. An index name resolves to its entity through `listIndexes()`, as on the native route.
- On these four entities, matching uses the native `q` filter of `query.graph`, a substring match on the searchable columns, in default order, with the native fallback fields. It does not follow the index ranking.
- Other configured search entities (products, regions, customer groups...) are common to both segments. They stay on the native handler, with their index if any, on both routes.
- Without `entity`, both routes search the native default entities together with every registered index, without duplicate names. A Company-only index therefore keeps catalogue resources available through native graph fallback. An explicit `entity` list keeps the caller's order.
- Entities the user cannot read are dropped, as on the native route.

## Relation fields

Native `fields` paths are followed by the query graph without the segment filters. Core serves the commerce relations itself where they are scoped: customer `orders`, customer `groups.customers` and group `customers`. Every Admin route rejects, before any query, a path that would cross from one order or customer to other orders or customers. The answer is 400 `Fields cross order or customer relations and are not supported: <fields>`.

| Route family | Allowed, for example | Rejected, for example |
| --- | --- | --- |
| Customers, Buyers, buyer candidates | `orders.*`, `orders.customer.id`, `groups.customers.*`, `groups.customers.orders.*` | `orders.customer.orders.id`, `orders.customer.groups.customers.id` |
| Customer groups | `customers.*`, `customers.orders.*` | `customers.orders.customer.orders.id` |
| Orders, draft orders, order edits | `customer.*`, `customer.groups.id` | `customer.orders.id`, `customer.groups.customers.id` |
| Other records (returns, payments...) | `order.*`, `order.customer.*`, `customer.*` | `order.customer.orders.id`, `orders.id` |

Customers reached through these allowed paths follow the scoping above: group members are B2C customers and their `orders` are personal orders.

Relations to Company links (`b2b_context`, `buyers`, `order_contexts`...) and `draft_orders` follow the same rule. `metadata.*` paths name JSON keys and are always accepted. Default fields are defined by the server and are not checked.

## Commerce mode

`GET /admin/b2b/settings/commerce` requires `store` read and returns the effective `{commerce: {mode}}` for compatibility. Configure the required `options.commerce.mode` as `mixed` or `b2b_only` in the Core declaration in `medusa-config.ts`; there is no default. The backend loads it in memory at startup. Database rows and environment flags do not override it. Apply changes through code and restart/rebuild the affected backend and storefront. The former POST and settings workflow refuse changes with HTTP 409 and `configuration_managed_in_code`; the Admin no longer offers a Commerce editor.

`mixed` keeps personal native Store commerce and Company commerce side by side. `b2b_only` closes native personal commerce, including products/variants, auxiliary catalog routes, carts, payments, orders, returns and future native commerce routes. This refusal applies to signed-in Customers with an active Buyer membership too: purchases must use the Company-scoped APIs. The Admin menus follow the same mode. Invalid or missing code configuration fails startup rather than silently opening commerce.

The B2B namespace retains its existing customer authentication, Company membership, status, resource ownership and sales-channel checks. Passing the commerce-mode gate grants no Company permission. Bootstrap exceptions are exact paths and methods:

- Native `/auth/*` stays outside the Store namespace. POST `/store/customers` keeps native authentication with `allowUnregistered`, so an authenticated identity can create its Customer.
- GET/POST `/store/customers/me`, GET/POST its `/addresses` collection and GET/POST/DELETE an address item retain native customer authentication.
- GET `/store/regions`, `/store/currencies`, `/store/locales` and their detail routes retain native publishable-key validation. They support country, currency and language selection before Company admission.
- `/store/b2b/me/companies`, admission requests and invitation acceptance stay reachable with their own authentication before a Buyer membership exists. GET `/store/b2b/admission-settings` and `/store/b2b/starter-capabilities` require a native Store publishable key but do not require a Customer. POST `/store/b2b/invitations/claim` requires a native authenticated customer identity via bearer with `allowUnregistered: true`; its handler validates the invitation and derives the email from the authentication provider. Other methods or paths receive normal customer authentication.

An unauthenticated account bootstrap may return 401; that is distinct from a Company permission refusal. CORS preflight preserves native handling. HEAD does not bypass the commerce policy. Static assets and images already served publicly outside `/store` remain public; this mode does not turn asset storage into private storage.
