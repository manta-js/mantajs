# B2B HTTP reference

[Reference](index.md) · [Delegated native contracts](native-api.md) · [Complete flows](use-cases.md)

This page describes Company contracts. The [route and delegation inventory](api-route-inventory.md) lists the plugin’s HTTP exports; this structural inventory does not prove execution. Delegated endpoints retain the pinned Medusa version's validation and responses, detailed in [native contracts](native-api.md). Additional application routes must define their own permissions.

## Explicit commercial tracking

With Sales Representative V1 installed, native Admin Users can explicitly filter Company and Order lists. `portfolio=mine` selects the authenticated User, `sales_representative_id=<user_id>` selects a representative, and `unassigned=true` selects unassigned records. Select one criterion at a time; `portfolio=all` or no selection retains the ordinary native list. Company results use current assignments; Orders use committed placement responsibility. No separate Sales profile or restrictive ACL is installed.

The selection applies to GET `/admin/b2b/companies`, GET `/admin/b2b/orders` and GET `/admin/b2b/orders/export`. For example, `/admin/b2b/orders/export?portfolio=mine&format=csv` exports the same tracking selection without limiting it to one UI page. The native Orders filter menu exposes **Portfolio → My orders / All orders**; an embedded Company Orders list keeps its fixed Company and does not inherit a hidden global preference.

References below to an active Sales portfolio concern Core's optional explicit request-scope contract for application integrations. V1 tracking does not automatically scope invitations, offers, details or mutations, and grants no additional resource permissions.

## Authentication, errors and concurrency

Store Company purchasing/team routes: a channel-associated `x-publishable-api-key` plus native Customer identity through a session or `Authorization: Bearer <token>`. The Customer comes from authentication, never an arbitrary field. The Company and current Buyer must be active. A merchant User is not a Store Buyer. Admission intake, claim/acceptance and anonymous bootstrap use the distinct checks in [admission](admission.md): intake and acceptance require no prior Buyer, claim requires a native authenticated unregistered bearer identity, and public settings/capabilities require the publishable key.

Admin: native User through a session or bearer token. Native middleware also advertises api-key, but Core requires actor_type=user: a native secret key remains refused by this complete chain. A publishable key never establishes merchant identity. Native `authorize()` checks cover `b2b_company`, `b2b_company_group`, `order`, `price_list`, `promotion`, `campaign`, `customer`, and read/create/update/delete operations according to the route. The resource registry and its migration are part of this integration. The application must configure its RBAC profile/license; the presence of these calls does not qualify that profile in every installation. A `policies` property alone does not replace native `authorize()`. Core's global helpers require an unscoped RBAC context; no Company-scoped delegation or ACL inferred from User.metadata is provided. Never expose an Admin token to a storefront.

B2B responses are private with `Cache-Control: private, no-store`. Errors use the Medusa envelope, generally `{type,message,code?}`: 400 (`invalid_data`) for validation or inconsistent currency/channel/address, 401 for missing identity, 403 for denied Company access, 404 for a resource outside the company or a nonexistent native object, 409 for a purchase hold or a Cart→Draft recovery conflict, and 422 `duplicate_error` for a duplicate Buyer email. Do not assume every rejected ID returns the same status. Messages are diagnostics, not a stable client protocol.

```json
{"type":"invalid_data","message":"A valid checkout email is required"}
```

Core schemas declared strict reject unknown fields. Native adapters apply their own schemas. HTTP 200 does not replace checking effects. Attachments and memberships are idempotent as described in [extensions](extensions.md); creating a new Company/cart/Order is not guaranteed idempotent for an arbitrary client key. Do not blindly retry a creation POST after losing its response: find and reconcile the result before creating another. Locks/compensation do not atomically cancel an already initiated payment during revocation.

For line additions only, the new [Cart intent endpoint](cart-line-item-intents.md) binds a stable UUID to one authorized actor/resource/delta and uses the native durable workflow engine. Its 200/202 contract and 24-hour retention do not change legacy creation endpoints.

Purchase hold: a B2B cart reserved by a holder module refuses Buyer mutations with HTTP 409. For Core’s MedusaError conflicts, the Medusa 2.25.2 HTTP envelope retains `type:"conflict"`, sets `code:"invalid_state_error"` and uses the native generic conflict message. Do not treat that message as a stable client protocol. The identifiers `cart_held` (active hold), `cart_transferred` (purchase transferred permanently), `cart_hold_released` (commit of a released hold), `cart_completed` (attempt to hold a cart that already has an order) and `cart_draft_needs_recovery` are internal service diagnostics, not guaranteed HTTP JSON codes. For Cart→Draft, reread the preparation to check its `needs_recovery` state. Reads remain available. Do not loop on the mutation: reread the cart's `b2b_purchase_state`. See [security](security.md#purchase-holds-and-lock-order).

## Pagination and common formats

`Page` means integer `limit` 1–100, default 20, and integer `offset` ≥0. Responses are `{collection,count,limit,offset}`. Admin Company/address/buyer lists default to 100. Admin Orders lists (`/admin/b2b/orders` and `.../companies/:company_id/orders`) follow the native default of 15; Store Orders lists use `Page` (20). Paginated JSON export GET has its own default of 20, separate from native CSV export POST. Send the size explicitly. Delegated catalog and Draft lists retain their native parameters: see [native contracts](native-api.md).

`ID` = nonempty string, limited to 100 where the Core schema requires it. Amounts retain the native model's units and currency; do not impose a cents conversion on responses. Buyer/direct Admin Order quantities: integers 1–10 000.

Admin `Address` requires `label` (1–100), `address_1` (1–200), nonempty `city` and `postal_code`, and a two-letter lowercase `country_code`. `first_name`, `last_name`, `company` default to `""`; `address_2`, `province`, `phone` are optional/nullable. For Admin shipping, add `kind:"shipping"`. Dedicated billing: omit `kind`, label defaults to `Billing`. The text field `company` is not `company_id`.

`CheckoutAddress` is a strict partial object with `first_name`, `last_name`, `company`, `address_1`, `address_2`, `city`, `postal_code`, `country_code`, `province`, `phone`. At least one field; primary fields must be nonempty when supplied; country is two lowercase letters and phone is trimmed to 1–100. No arbitrary address ID or attribution marker. This change is local to the cart and does not save a CompanyAddress.

## Store: account and catalog

In the tables, `C = /store/b2b`. Select a company from `GET /store/b2b/me/companies` and send its ID in `X-Manta-Company-Id` on every company request. Missing or ambiguous headers return 400. Each endpoint verifies membership and permissions independently. Account, admission and invitation acceptance endpoints work before selection.

Company responses are private and marked `no-store`. Include customer and company IDs in client query keys. Discard outstanding responses for the previous context when switching companies.

| Method / path | Input | Response / effect |
| --- | --- | --- |
| GET `/store/b2b/me/companies` | Page | `{companies,count,limit,offset}`, active companies of the active Buyer. |
| POST `/store/b2b/me/companies` | `{name,currency_code,billing_address}` below | 202 `{admission_request}` in review; 201 `{admission_request,company,buyer}` in immediate; 403 in invitation-only. |
| GET `C/company` | — | `{company}`. |
| POST `C/company` | [Partial update](guides/en/api.md#company-details) | Requires `company.manage`. |
| GET `C/products` | Catalog context + native product parameters | `{products,count,limit,offset}` and native prices. |
| GET `C/products/:product_id` | Catalog context + `fields?` | `{product}`. |
| GET `C/product-variants` | Catalog context + native variant parameters | `{variants,count,limit,offset}`. |
| GET `C/product-variants/:variant_id` | Catalog context + `fields?` | `{variant}`. |

Store registration: trimmed `name` 1–200, `currency_code` three lowercase letters, strict `billing_address` with `address_1` 1–200, `city` 1–100, `postal_code` 1–30, `country_code` two lowercase letters; optional names ≤100 (default empty), optional `address_2` ≤200, province ≤100, phone ≤50. The server generates the slug; no `customer_id`, status, group or metadata is accepted. Admission mode is derived from persisted server policy; request fields cannot choose it. The default review path grants no Company access.

Catalog context: required `region_id`, with the Company's currency; `sales_channel_id` must be covered by the key. It is inferred only if the key covers one channel; multiple channels without a choice = 400. `cart_id?` must belong to the same Company/region/channel. Medusa normalizes permitted native filters/expansions; the guard rejects forbidden commerce expansions. The native catalog is retained rather than a separate B2B product list.

## Store: shared address book

| Method / path | Input | Response / effect |
| --- | --- | --- |
| GET `C/addresses` | Page, `kind?`, `city?`, `country_code?`, `postal_code?`, `q?` | `{addresses,count,limit,offset}`; sorted by creation ASC then ID. |
| POST `C/addresses` | Native address + `kind?`, `label?` | 201 `{address,company}`. |
| GET `C/addresses/:address_id` | — | The Company's `{address}`. |
| POST `C/addresses/:address_id` | Address fields to change | `{address,company}`. |
| DELETE `C/addresses/:address_id` | — | `{id,object:"address",deleted:true,parent:company}`; soft-deletes shipping address. |

Native address fields include names, `company`, address lines, city, country, postal code, province, phone, `address_name`, metadata, `is_default_billing` and `is_default_shipping`. If absent, `kind` is inferred from `is_default_billing`; label comes from `label`, `address_name`, then `Billing/Shipping`. The projection adds `address_name=label` and default booleans. Do not change an existing address's kind or delete billing; edit it directly. The service protects singleton billing and a unique default shipping address under the Company lock. All active members can edit the shared address book in the baseline.

## Store: cart, shipping and payment

| Method / path | Body / parameters | Response / effect |
| --- | --- | --- |
| GET `C/carts` | Page, `completed=false/true/all` (default false) | `{carts,count,limit,offset}`; shared, sorted by creation DESC then ID. |
| POST `C/carts` | `{region_id,sales_channel_id,address_id?,email?,shipping_address?:CheckoutAddress}` | 201 `{cart}`; server-side attribution/Customer, copied addresses. |
| GET `C/carts/:cart_id` | — | `{cart}` with `cart.b2b_purchase_state` = `open`/`held`/`transferred`; holder is never exposed. |
| POST `C/carts/:cart_id` | `{address_id?,email?,shipping_address?}`, at least one field | `{cart}` with `b2b_purchase_state`; valid `email`, transaction contact details. |
| POST `C/carts/:cart_id/line-items` | `{variant_id,quantity}` | `{cart}`; native calculation. |
| POST `C/carts/:cart_id/line-items/:line_id` | `{quantity}` | `{cart}`; line must belong to the cart. |
| DELETE `C/carts/:cart_id/line-items/:line_id` | — | `{cart}`. |
| POST `C/carts/:cart_id/promotions` | `{promo_codes:string[],action?:"add"/"remove"/"replace"}` | `{cart,...native result}`; action defaults to add, ≤50 trimmed nonempty codes. |
| GET `C/carts/:cart_id/shipping-options` | — | Native `{shipping_options}` with prices. |
| POST `C/carts/:cart_id/shipping-options/:option_id/calculate` | `{data?:object,cart_id?:ID}` | `{shipping_option}` with calculated_price; option checked for availability to this cart. |
| POST `C/shipping-options/:option_id/calculate` | `{cart_id,data?:object}` | Same response. |
| POST `C/carts/:cart_id/shipping-methods` | `{option_id}` | `{cart}`; native method. |
| POST `C/carts/:cart_id/taxes` | `{}` | `{cart}`; forces native tax calculation. |
| POST `C/carts/:cart_id/customer` | Native attachment contract, generally `{}` | `{cart}`; current Customer becomes the native contact, explicit cart email retained, historical creator unchanged. |
| POST `C/carts/:cart_id/payment-collections` | `{cart_id?:ID}` | `{payment_collection,cart}`; creates if absent. |
| POST `C/payment-collections` | `{cart_id}` | Same response. |
| POST `C/carts/:cart_id/payment-sessions` | `{provider_id,data?:object}` | `{cart,payment_collection}`; checks contact, native refresh then session creation. |
| POST `C/carts/:cart_id/payment-sessions/:session_id` | `{client_data:object}` | `{cart,payment_collection}`; session checked through the authorized cart. |
| POST `C/carts/:cart_id/payment-collections/:payment_collection_id/payment-sessions/:session_id` | `{client_data:object}` | Same effect; collection also checked. |
| POST `C/carts/:cart_id/complete` | `{}` | `{order}`; persisted completion and attribution workflow. An incomplete cart whose authorized session is linked to a canceled payment is refused with 400; renew sessions through `C/carts/:cart_id/payment-sessions` before retrying. |

`address_id` is an address of this Company. Without a choice: default shipping, otherwise first shipping, otherwise billing. Region, currency and channel are checked. Missing email at creation = no order email; it is not inferred from the signed-in Customer. A valid email and nonempty recipient phone are required before dedicated payment session creation and completion. Other native preparation operations retain their contracts; final validation remains mandatory.

On a `held` or `transferred` cart, POST/DELETE operations in this table that write to the cart or its payment (update, lines, promotions, shipping method, taxes, Customer, payment collection and sessions, completion) return 409 without effects; cart/shipping-option GET and option calculation remain available. Some adapters validate their body before this check: an invalid body can therefore receive 400 instead of 409.

For line deletion, taxes, collection and payment sessions, the check runs again under the native cart lock. A lock already held for more than 2 s fails the call without effects; reread the cart before retrying. `POST .../payment-sessions` is a single unit: refresh, collection if absent, then session. If the session fails, the unit is compensated and a collection created by that call disappears. A previously existing collection remains.

A body `cart_id` must match the URL when present there. A session/collection from another cart is refused. The application defines the provider and its `data/client_data`; Core qualifies no real PSP. Completion retains native totals and the first placement actor; see [extensions](extensions.md).

## Store: orders, returns and transfers

| Method / path | Input | Response / effect |
| --- | --- | --- |
| GET `C/orders` | Page, `q?`, `status?`, `email?`, `customer_id?`, `display_id?`, `order?` | `{orders,count,limit,offset}`; excludes drafts, includes canceled orders. |
| GET `C/orders/:order_id` | — | `{order}` enriched with `company` and `b2b_context`. |
| POST `C/returns` | Strict native return described in [native contracts](native-api.md) | `{return}`; Order Company check then native workflow. |
| POST `C/orders/:order_id/transfer/request` | `{description?:string,update_order_email?:boolean}` | `{order}`; native request for the current Customer. |
| POST `C/orders/:order_id/transfer/accept` | Nonempty `{token:string}` | `{order}`; transfer target must also be an active member. |
| POST `C/orders/:order_id/transfer/decline` | Nonempty `{token:string}` | `{order}`. |
| POST `C/orders/:order_id/transfer/cancel` | `{}` | `{order}`. |

Order sorting: `created_at`, `updated_at`, `display_id`, `id`, prefix `-` for DESC, default `-created_at`, ID as tie-breaker. Filters remain intersected with Company attributions before count/pagination. The `customer_id` filter is a selection, not a default author permission. A native transfer changes the Customer contact, never Company attribution or provenance.

## Admin: companies and people

`A = /admin/b2b/companies`, `D = A/:company_id`. Reads/mutations carry the corresponding native `b2b_company` permissions; `/customers` routes use `customer`.

| Method / path | Input | Response / effect |
| --- | --- | --- |
| GET `A` | Page (default 100), `q?`, `status?`, country/city/currency, `order?` | `{companies,count,limit,offset}` with billing/count projections. |
| POST `A` | `{name,slug,currency_code?,status?,metadata?,billing_address?:Address}` | 201 `{company}`; transactional creation with optional billing. |
| GET `A/filter-options` | — | Directory country/city/currency options. |
| GET `D` | — | `{company}`. |
| POST `D` | Partial Company fields | `{company}`. |
| GET `D/billing-address` | — | `{address}`; singleton may be absent. |
| POST `D/billing-address` | Billing address | `{address}`; singleton upsert. |
| GET `D/addresses` | Page (default 100), `kind?` | `{addresses,count,limit,offset}`. |
| POST `D/addresses` | Address + `kind` | 201 `{address}`. |
| POST `D/addresses/:address_id` | Partial Address | `{address}`; kind/billing checked. |
| DELETE `D/addresses/:address_id` | — | 204; shipping only. |
| GET `D/buyers` | Page (default 100) | `{buyers,count,limit,offset}` and Customer projections, including native `has_account`. |
| POST `D/buyers` | `{customer_id,role?}` or `{email,role?}` | 201 invitation onboarding result; no membership is created before recipient acceptance. |
| POST `D/buyers/create` | `{email,role?}` | 201 invitation onboarding result; same consent flow for a new email, existing Customer or another Company’s Buyer. No Customer profile is edited or created by this command. |
| DELETE `D/buyers/:customer_id` | — | 204; idempotent revocation. |
| GET `D/orders` | Native Order list query: `fields`, filters, `q`, `order`, `email?`, `display_id?`, page (default 15, max 100) | `{orders,count,limit,offset}` enriched with `b2b_context` and `company`; path Company only. |
| GET `/admin/b2b/customers/:customer_id/companies` | — | `{companies,buyers}` for the person's active memberships. |

## Buyer contact and store account

**Invite a Buyer** requests the recipient’s consent; it does not immediately create or reactivate membership. Both native form entry points issue the same expiring invitation. Selecting an existing Customer reads their canonical email only. The recipient signs in or registers, owns their profile and explicitly accepts; only acceptance creates/reactivates that specific Buyer–Company link. An email match alone never authorizes membership. See [invitations](admission.md) and [Company roles](guides/en/company-roles.md).

The Company’s Buyers table contains active memberships. Pending invitations appear in its Invitations section. Revocation of membership preserves the native Customer and historical attribution. Native `has_account` describes a personal login, not whether a Company invitation was accepted. In mixed mode the personal-account column can display this information; Company membership and invitation states remain separate.

Company: trimmed name 1–200, lowercase/digit/hyphen slug 1–100 beginning with an alphanumeric character, currency three lowercase letters (default `eur`), status active/suspended (default active), optional nullable metadata object. `email` and `phone` are refused. The Admin form requires billing; the backend allows it to be completed later. Directory sorting: name, slug, status, currency_code, created_at, updated_at, `-` for DESC, default `-created_at`. Private search includes permitted projections, accents and any native fuzzy matching; it does not change permissions.

Optional Company VAT is stored at `metadata.vat_number`: a trimmed string up to50 characters, or null to clear. Empty strings normalize to null. The native Admin creation/edit forms expose this field and Company details display it. Omitted metadata/fiscal fields remain omitted from partial edits; the VAT editor sends only the changed metadata key so native metadata merging preserves unrelated integration data. Core does not infer a VAT number from billing addresses or validate a country's tax-registration status.

## Admin: groups and audiences

`G = /admin/b2b/company-groups`; native `b2b_company_group` permissions. A group is a static audience, without a parent company.

| Method / path | Input | Response / effect |
| --- | --- | --- |
| GET `G` | Page, `q?`, `order?` | `{company_groups,count,limit,offset}`. |
| POST `G` | `{name,description?,metadata?}` | 201 `{company_group}`. |
| GET `G/:group_id` | — | `{company_group}`. |
| POST `G/:group_id` | Partial fields | `{company_group}`. |
| DELETE `G/:group_id` | — | 204; soft deletion. |
| GET `G/:group_id/companies` | Page | `{companies,count,limit,offset}`. |
| POST `G/:group_id/companies` | `{company_ids:string[]}` 1–100 | `{company_group}`; all IDs checked, idempotent addition. |
| DELETE `G/:group_id/companies/:company_id` | — | 204; idempotent removal. |
| GET/POST `/admin/b2b/price-lists/:id/audience` | POST: Audience | `{company_ids,company_group_ids,commerce_types?}`; native Pricing rule. |
| GET/POST `/admin/b2b/promotions/:id/audience` | POST: Audience | Same shape; native Promotion rules. |

Group name trimmed 1–200, nullable trimmed description ≤2000, nullable metadata. Sort by name/created_at/updated_at, default `-created_at`. The per-call addition limit does not limit total membership.

Audience reads require the native offer's read permission. They include only assigned Company/group IDs and their names, with at most 100 names per family and the active Sales portfolio applied. This bounded offer content does not require Company/group directory read rights; it grants no directory browsing or Company detail access. Writes and creation validate every selected target within the same active Sales portfolio. An inaccessible or deleted assignment remains an ID in the read DTO so opening a native dates/rules form cannot silently erase it; an audience change must resolve all such targets before it can be saved.

Audience: `company_ids` and `company_group_ids` arrays ≤100 each, default `[]`; deduplicated IDs of existing entities; `commerce_types?` array of 1–2 `b2c`/`b2b` values. Company/group arrays replace the corresponding Core audiences; other native rules are retained. Omitting commerce_types retains its existing rule; GET without a rule returns both commerce types. Company targeting is a union: a Company is eligible when named in `company_ids` OR currently a member of at least one `company_group_ids` group. A Company matching both is evaluated once. Other native conditions remain cumulative. Sending `[]` removes that family's targeting and can widen an audience: reread before changing.

## Admin: commerce mode and global search

`GET /admin/b2b/settings/commerce` requires native `store` read and returns the effective `commerce.mode` and the boolean `capabilities.sales_representative`. When false, skip the optional sales representative lookup. This flag indicates module registration and grants no permissions. Core requires `options.commerce.mode:"mixed"|"b2b_only"` in `medusa-config.ts`, with no default. It is loaded in memory at startup; database rows and environment flags do not override it. The former POST requires native `store` update but refuses mutation with HTTP 409 and `configuration_managed_in_code`. Apply changes in code and restart/rebuild the affected backend and storefront. `b2b_only` also closes native personal Store commerce, including the public catalog and personal checkout, for anonymous and signed-in Customers. Buying uses Company routes and requires current Company/Buyer authorization. Identity, admission and reference-data bootstrap remain available under their own native authentication and publishable-key checks. See [the Store access policy](segmentation.md#commerce-mode).

`GET /admin/b2b/search` reuses native Search query validation and authentication. It returns `{results:[{entity,data,count,offset,limit}]}` with private/no-store caching. Orders, buyers, price lists and promotions are filtered to B2B before count/pagination; unreadable entities are omitted. Companies are searched from the Companies list rather than a new global-search entity. Other configured entities retain native handling. See [segmentation](segmentation.md#global-search) for entity selection, indexed versus graph behavior and the native B2C `/admin/search` counterpart.

## Admin: campaigns

`GET/POST /admin/b2b/campaigns`, `GET/POST/DELETE /admin/b2b/campaigns/:id` and `POST /admin/b2b/campaigns/:id/promotions` use native Campaign bodies and responses. Association accepts `{add?:string[],remove?:string[]}`: additions must be unattached, business-only promotions in the same purchase context, and removals must belong to this campaign. The list accepts `id` (string or array), including retrieval of an existing selection.

A campaign owns its budget and dates. Companies/Company groups targeting belongs to each associated promotion, through its form or `/audience`; campaigns expose no Company targeting API and do not propagate rules. An empty B2B campaign retains its context. Historical mixed campaigns show a warning and are not reassigned automatically.

## Admin: orders and exports

| Method / path | Input | Response / effect |
| --- | --- | --- |
| GET `/admin/b2b/orders` | Native Order list query (`fields`, filters, `q`, `order`, page default 15, max 100), `email?`, `display_id?`, `company_id?` | `{orders,count,limit,offset}` enriched with `b2b_context` and `company`, excluding drafts. |
| POST `/admin/b2b/orders` | Body below | 201 `{order}`; attribution and native reservations. |
| GET `/admin/b2b/orders/:order_id` | — | `{order}`; B2B attribution required. Like the native Order reader, GET/HEAD on this path and its sub-resources also read an attributed Company Draft; every other method returns 404 for a Draft, whose writes go through `/admin/b2b/draft-orders`. |
| GET `/admin/b2b/orders/:order_id/context` | — | `{b2b_context,company}` for an attributed Company Order. The Company context widget mounts only on B2B order pages; native personal order pages do not request this endpoint. |
| GET `/admin/b2b/orders/export` | Page (default 20, max 100), `q?`, `status?`, `email?`, `customer_id?`, `display_id?`, `order?` (created_at, updated_at, display_id, id), `company_id?` | Paginated JSON, default Order fields; advance offset until count. |
| POST `/admin/b2b/orders/export` | Native Order query filters, `company_id?` | 202 `{transaction_id}` through native CSV export then notification/file. |

Native list projections omit `email` by default. Filtering (`q`, `email`, etc.) does not select the corresponding response field. For example: `GET /admin/b2b/orders?company_id=bcomp_example&status=pending&q=contact%40example.test&fields=%2Bemail`. Native `q` performs case-insensitive substring search combined with Company and status filters. The native Admin order list default is 15.

Strict creation body: required `company_id`, `region_id`, `sales_channel_id`, valid `email`; `customer_id?`, `shipping_address_id?`, `shipping_phone?` trimmed 1–100; `items` 1–100 strict objects `{variant_id,quantity}` with integer quantity 1–10 000. Actor/origin come from the server. Active Company, region with matching currency, optional Customer must be an active member. Recipient phone is required after address resolution. No synthetic Customer or authoritative client-supplied amount. The operation creates an Order; it does not automatically collect payment.

`POST /admin/b2b/returns/:id/receive/confirm` confirms the open Company return receipt. Each return item’s `received_quantity` includes damaged units. On order items, `detail.return_received_quantity` counts normal units and damaged quantities are recorded separately. Only normal (undamaged) units return to stock. After a partial receipt, the same Company return can receive its remaining quantity. A fully received return cannot be confirmed again.

## Admin: Company Drafts

`B = /admin/b2b/draft-orders`, `E = B/:id/edit`. Native permissions use `order`. Each operation checks a B2B-attributed draft Order; the optional query `company_id` narrows selection where the adapter uses it.

| Method / path | Contract |
| --- | --- |
| GET `B` | Native Draft list query (`fields`, filters, `order`, page) + `company_id?` → `{draft_orders,count,limit,offset}`; each Draft is enriched with `b2b_context` and `company`, as in Order lists. |
| POST `B` | DraftCreate below → 201 `{draft_order}`. |
| GET `B/:id` | `fields?` → `{draft_order}` enriched with `b2b_context` and `company`. |
| POST `B/:id` | `{shipping_address_id?,locale?,email?,shipping_phone?}` → `{draft_order}`. |
| DELETE `B/:id` | Native deletion of the attributed Draft. |
| POST `B/:id/convert-to-order` | Active Company/currency/contact validation then native conversion. |
| POST/DELETE `E` | Start/cancel native editing. |
| POST `E/items` | Add native lines. |
| POST/DELETE `E/items/:action_id` | Update/delete a line action. |
| POST `E/items/item/:item_id` | Edit an existing line. |
| POST/DELETE `E/promotions` | `{promo_codes:string[]}`; native addition/removal. |
| POST `E/shipping-methods` | Add a native shipping method. |
| POST/DELETE `E/shipping-methods/:action_id` | Edit/delete a shipping action. |
| POST/DELETE `E/shipping-methods/method/:method_id` | Edit/remove an existing method. |
| POST `E/request` | Native change request. |
| POST `E/confirm` | Native change confirmation. |

Strict public DraftCreate: `company_id`, `region_id`, `sales_channel_id`, required `customer_id`; valid `email?`, `shipping_phone?`, `shipping_address_id?`, `locale?`, `no_notification_order?`, `promo_codes?:string[]` ≤100, `shipping_methods?` strict objects `{name,shipping_option_id,amount>=0,data?}`; `items?` ≤100 strict objects `{variant_id?,title?,quantity>0,unit_price>=0?,metadata?}` with variant_id or title. Nullish fields are accepted for variant_id/title/unit_price/metadata. A new public Company Draft requires an existing Customer who is a current active Buyer of that Company; a Guest Buyer is valid and an email alone cannot replace selection. A Draft can have no items or final contact details; conversion requires email and phone. Existing Drafts remain readable/editable without retroactive Buyer assignment. The privileged shared workflow retains its optional contact identity for server-controlled cart preparation; that is a separate contract and is not accepted as a bypass field by this public endpoint. Explicit negotiated prices are retained. No reservation before conversion; native workflows still manage stock.

Editing schemas, native response envelopes and a lifecycle example are in [native contracts](native-api.md). Do not send the Company creation body to the native Draft controller: the B2B adapter restricts attribution and address updates.

At creation, send `shipping_address_id: null` to leave delivery open. Omit the field for the usual company default. Delivery phone and shipping methods require an address.

The Company Draft address editor selects an address owned by that Company, or changes the delivery phone. It does not accept a free-form personal address; add or edit the Company address first. Its form requires an address selection or phone change before saving. `sales_channel_id?` is accepted by DraftUpdate only for a draft that is not linked to a proposition and when it identifies an existing active native sales channel. A linked draft keeps its channel from preparation onward: both the direct Company Draft API and the native negotiation API reject that field, including a no-op resubmission. A rejected channel field never starts a commercial revision or clears an existing Buyer change request. Create another proposition to use another channel. The Company attribution and original placement provenance remain unchanged.

Native Draft detail reads its record through `GET /admin/b2b/orders/:id`. That response includes the authoritative `is_draft_order` discriminator and, for drafts, current `draft_management` beside the Company attribution. Explicit client field selections still retain this discriminator so native Draft controls receive the same ownership context as the dedicated Draft endpoint. Core and Sales Proposals reuse one Company identity section in their native Draft detail: Company first, with the contact and addresses subject to their native read permissions. Native negotiation reads reuse the Company already authorized by the guard and never expand unrelated Company metadata.

The merchant-only `GET /admin/b2b/draft-orders/:id/proposal` observation includes the proposition origin, lifecycle stage and observed revision. A private preparation has no workspace link and remains unavailable to Buyers. Failed publication keeps that same preparation; an explicit retry uses the newly observed draft version and proposition revision after the merchant repairs validation errors. The observation exposes an installed workspace path only after the draft has left preparation.

### Admin transaction contacts and directory permissions

The commerce DTOs follow native Medusa resource authorization: an authorized Order, Cart or negotiation read includes its stored commercial contact and delivery snapshot. This is transaction data, not permission to browse the Customer directory, and these APIs do not claim field-level RBAC redaction of arbitrary commercial snapshots, free-text notes or historical messages. Company/cart reads and Order/negotiation reads retain their existing resource guards and Sales portfolio scope; the Store contracts are unchanged. The Admin presentation consistently requires `customer:read` for the Contact identity cells/sections, and Order addresses require both `customer:read` and `customer_address:read`. Company identity remains visible as transaction context; its directory link requires `b2b_company:read`.

## Effects on native routes

`GET /admin/orders` and `POST /admin/orders/export` exclude B2B attributions before count/pagination for all consumers. Details, actions, after-sales flows and payments, customers, customer groups, price lists and promotions are segmented on the server: see [Admin segmentation](segmentation.md). Native `/admin/draft-orders/:id/convert-to-order` returns 404 for an attributed Company Draft, even when contact, Company and currency are valid. Convert it through `/admin/b2b/draft-orders/:id/convert-to-order`, which checks those preconditions before native conversion. Changing the URL cannot bypass the resource guard.

The Store guard covers direct access to attributed carts/orders/collections (including a Company order pending placement: `GET /store/orders/:id` directs callers to the Company API), forged B2B markers and certain commerce expansions. `GET /store/orders` retains personal history by excluding B2B IDs. The plugin also provides `/store/products` and `/store/product-variants` list/detail handlers to preserve native B2C context. A private storefront must add its access policy; Core does not automatically close personal sales. Check route collisions with other plugins.

## Create an offer targeting companies

`POST /admin/b2b/price-lists` and `POST /admin/b2b/promotions` accept the native creation body, with this optional field added by Core.

```json
{
  "additional_data": {
    "b2b_audience": {
      "company_ids": ["bcomp_example"]
    }
  }
}
```

This excerpt targets named Companies only. For groups, use `company_group_ids` instead or alongside `company_ids`. With both families, either criterion is sufficient (OR). This excerpt shows only the targeting field. Each list accepts up to 100 IDs, which must identify existing entities. Core deduplicates IDs and saves targeting with the offer's rules. The `/audience` API reads or changes these rules after creation.

## Company cart collection and private draft preparation

Core owns `GET /admin/b2b/carts` and `GET /admin/b2b/carts/:id`, independently of Quotation or Sales Proposals. List query: offset >=0 (default 0), limit 1–100 (default 20), optional company_id and q (<=200 characters); the response is `{carts,count,offset,limit}`. Search covers cart reference, Company name and contact email. Query filters run before pagination/count. Detail returns `{cart}` with native fields, Company and purchase state. These are privileged merchant views, never Store projections.

`POST /admin/b2b/carts/:id/draft` accepts `{mode:"copy"|"transfer",idempotency_key:string,customer_id?:string}` and rejects unknown fields. `idempotency_key` and any supplied `customer_id` are non-empty strings of at most 120 characters. The authenticated merchant supplies actor identity; Company is derived from CartContext, not a request field. Requires Company update and Order create policies; list/detail require Company read. Result: `{preparation,draft_order_id}`. A preparation stores its reserved native draft ID and state (`prepared`, `creating`, `ready`, `needs_recovery`). A successful new operation or intact `ready` replay returns 201; do not infer a second draft from this status. An existing native Order with a non-`ready` preparation returns 409 `needs_recovery`, never a successful automatic finalization.

Copy preserves the cart's independent purchase path. Transfer commits a Core purchase hold and permanently disables customer mutation/checkout of that cart. Neither mode creates a quotation or Sales Proposal; the private native draft can later be published explicitly through the Sales Proposals plugin. Cart completion, inconsistent ownership, empty/invalid lines and active payment sessions are refused before native creation. Core uses the same cart locks as checkout.

Idempotency is scoped by Company, cart, merchant and key. Mode and optional `customer_id` are part of the request identity; changing either requires a new key. The selected Customer must be a current active Buyer of the source Company. Without an explicit selection, the historical creator is retained only while still an active Buyer; otherwise the draft keeps the cart contact email with no Customer. Selection does not alter the cart creator or grant access. The first snapshot supplies selected quantities/prices/contact/addresses; the draft follows native tax and commercial rules and must be reviewed before publication. This operation does not promise that every cart-specific promotion or shipping adjustment transfers unchanged. A successful Admin Copy action completes its browser idempotency attempt; a later explicit Copy starts a new key and can create another draft. Failed or interrupted responses retain the same key for replay. A reserved native draft is never silently recreated after deletion. An interruption after creation starts retains its transfer hold and journal. If the reserved native Order exists while the journal is not `ready`, the same-key request refuses with 409 `needs_recovery`; it does not attach, confirm, repair promotions or commit the transfer automatically. A `ready` response requires a server-side draft completion receipt v1, intact Company attribution and placement, and a consistent terminal transfer hold when applicable. The receipt is written atomically with `ready` only after the native workflow, initial promotion handling and transfer commit have completed. A legitimate later promotion change or removal does not invalidate this receipt. A broken invariant refuses the result. No automatic release may reopen a cart while a draft might exist. Reconcile through an authorized operational procedure; no sweeper, automatic repair or cross-merchant takeover is provided. See [operations](operations.md#cartdraftpreparation-diagnose-a-partial-operation).

`GET /admin/b2b/carts/:id/draft-preparations` lists its durable operations for authorized merchants, with offset/limit pagination and stable created_at/id order. It helps inspect a held cart after an interrupted request; it is not permission to overwrite a snapshot or release a terminal hold. The browser retains its attempt key in session storage where available to survive a reload. A different initiating merchant has a different idempotency scope.

A historical `ready` without a server-side draft completion receipt v1 also returns 409 `needs_recovery`. The historical status alone does not establish workflow completion. No client-supplied receipt field is accepted; these older results are not migrated automatically.

For these recovery refusals, **HTTP 409 is the transport contract** and `needs_recovery` is the persisted preparation state to inspect. Do not expect a JSON `code` or `error_code` field with that value: Medusa’s native error handler controls the response envelope. Error messages are human diagnostics, not stable client protocol. Read the authorized preparation listing and reconcile the native state before deciding an action.

## Reviewed company admission (1.1 candidate)

See [admission and team invitations](admission.md) for the Store/Admin contracts, state transitions and native notification template. POST `/store/b2b/me/companies` follows persisted registration policy, with review as default. The existing registration workflow preserves its validation hooks for both Store admission adapters.


Admission policy: anonymous `GET /store/b2b/admission-settings` returns only registration mode and issuance enablement. Intake returns 202 in review, 201 with Company/Buyer in immediate mode, and 403 in invitation-only mode. `POST /store/b2b/invitations/claim` accepts only `{token}` with native authenticated unregistered Customer bearer identity; it reuses a guest Customer or creates a native account without consuming the invitation. Re-login, then explicitly accept. See [the admission contract](admission.md) for settings, hooks and revocation semantics.

## B2B payment overview

`GET /admin/b2b/payment-overview` is a read-only merchant list behind native
`payment:read` and `order:read` policies and the global Admin context. It projects
native payments of confirmed Orders carrying persisted Company attribution. It
excludes personal Orders and Company Drafts; current portfolio selection is
applied before count and pagination. Native payment mutation routes are unchanged.

Filters: `q` (Company name, Order reference, payment ID or provider),
`company_id`, `provider_id`, `status`, `created_at` operator map, `limit`1–100,
`offset`0–100000, and `order` (`created_at`, `-created_at`, `amount`, `-amount`).
Status is `authorized`, `partially_captured`, `captured`, `partially_refunded`,
`refunded` or `canceled`. The response contains `payments`, `count`, `limit`,
`offset`. Each row includes Company/Order identifiers and labels, provider,
currency and native amounts as decimal strings: `amount`, `captured_amount`,
`refunded_amount`, `received_amount` (captures minus refunds). Authorizations are
not money received, and proof approval is not a capture.
