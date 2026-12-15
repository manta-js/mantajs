# Store and Admin API

## Identity and context

Every Store route uses Medusa's native publishable API key. Except the capability bootstrap, routes additionally require a native authenticated Customer that still exists. Personal requests explicitly include `?context=personal`. Company requests use the Company URL and revalidate active Buyer access before reading its data.

Admin routes require a native User. Reads use unscoped `store:read`; writes/deletes use `store:update`. Handlers revalidate the User even if invoked without their HTTP middleware. Company and variant picker UIs use the native resource APIs and their read permissions. The personal-owner directory below additionally requires native `customer:read`.

## Public capability bootstrap

`GET /store/lists-settings` requires only a valid publishable key. It is also available in B2B-only mode and while usage is disabled. The native Store router validates the key. Responses are `Cache-Control: no-store` and contain exactly:

```json
{"settings":{"enabled":true,"personal_enabled":true,"company_enabled":true,"templates_enabled":true}}
```

Flags are independent raw settings: global disabling does not reset the other values. This endpoint exposes no IDs, timestamps, owners or Admin metadata. Its private-commerce exception is the exact GET path, without a permissive prefix.

## Saved-list routes

Let `BASE` be `/store/lists?context=personal` for the personal collection, or `/store/b2b/companies/COMPANY_ID/lists` for Company usage. Keep `context=personal` in the query when appending personal detail/action paths.

| Method and path | Request | Result/effect |
| --- | --- | --- |
| GET collection | `limit`, `offset` | `{lists,count,limit,offset}`, only the current owner scope |
| POST collection | `{title}` |201 `{list}` with current owner and unpublished state |
| GET `/:id` | — | `{list}` including its items |
| POST `/:id` | `{title?}` | Rename the authorized list |
| DELETE `/:id` | — | Soft-delete, `{id,deleted:true}` |
| POST `/:id/items` | `{variant_id,quantity}` |201 `{item}`; duplicate active variant refused |
| POST `/:id/items/:item_id` | `{quantity}` | Update an item belonging to this authorized list |
| DELETE `/:id/items/:item_id` | — | Soft-delete this item |
| POST `/:id/copy` | `{title}` |201 independent list owned by the current destination context |
| POST `/:id/cart` | `{cart_id,item_ids?}` | Native cart batch, then `{cart}` |

Titles are trimmed strings of1–200 characters. IDs contain letters, digits, `_` or `-`, at most120 characters. Quantities are integers1–10000. Item IDs in a selection must be distinct and belong to this list; an omitted selection means all lines. Empty lists/selections are refused for transfer. Collection pagination uses limit1–100 (Store default50) and offset0–100000.

The Product list catalog is `GET /store/b2b/companies/COMPANY_ID/list-templates`. It exposes published merchant templates only and uses Store pagination. Read, copy and cart actions use the Company list-by-ID routes above. Personal template catalog, detail, copy and cart access are unavailable (`not_found`). Store customers cannot modify merchant templates.

Copying a Product list requires source access in the active Company and enabled Company-list usage. Personal wishlists cannot receive template copies. Direct template-to-cart requires enabled template usage, without requiring the destination's owned-list toggle.

## Admin routes

Collection rows contain parent metadata and `product_count`, `reference_count`, `quantity_total`; they do not include item arrays. Counts are aggregated in PostgreSQL for the already-filtered page of at most 100 list IDs. Missing/deleted native variants make the product count `null`; an empty list has zero counts. Item details remain available through the detail route.

`/admin/lists` supports collection GET/POST and `/admin/lists/:id` supports GET/POST/DELETE. Item routes mirror the item mutations above. Creation accepts `title`, `scope` (`personal`, `company`, `template`), the matching `customer_id` or `company_id`, and optional `published` for templates only. The owner must exist. Detail POST accepts `title?` and `published?`; ownership is immutable through this route. Publication on a personal/Company list is refused.

Admin GET filters: `scope`, `customer_id`, `company_id`, `published=true|false`, and `q` matching literal title/ID text (up to200 characters). Filters/search apply before pagination. `limit` is1–100, default20; `offset` is0–100000. `order` is a whitelisted field (`title`, `scope`, `published`, `created_at`, `updated_at`), optionally prefixed `-`; default `-created_at`, with a stable ID tie-breaker. Unknown sort expressions are refused.

Admin collection records add a current `owner_label` (nullable). Detail items add current variant/product title, SKU and thumbnail, or `variant:null` when unavailable. These are response data, not saved price/product snapshots.

`GET /admin/lists/settings` returns `{settings}`. POST accepts any subset of the four boolean usage flags. Disabled features retain their data and remain manageable by the merchant.

## Personal-owner directory

`GET /admin/lists/personal-owners` requires both unscoped native `store:read` and `customer:read`. It reads Customer identities for personal Lists, including Customers also used as Company Buyers. Core's `/admin/customers` B2C segment and `/admin/b2b/buyers` segment remain unchanged.

Parameters: native Customer `q` search (names, email and other native searchable Customer fields), `limit`1–100 default20, `offset`0–100000. Search/count precede pagination; order is `first_name ASC, last_name ASC, id ASC`. Deleted identities retain the native Customer module's exclusion rules. Response: `{customers:[{id,first_name,last_name}],count,limit,offset}`. No email, role, Company relation, commercial history, address or metadata is returned.

`GET /admin/lists/personal-owners/:customer_id` has the same permissions and returns `{customer:{id,first_name,last_name}}`, with the native404 for an absent/deleted Customer. Responses use `Cache-Control: private, no-store`. These read-only routes serve the personal filter and creation form through the same bounded native Combobox lookup. Searching an email does not display it as a label. Editing a List still leaves its owner immutable.

## Examples and failure handling

Environment variables below are caller-supplied values, not shipped credentials:

```sh
curl "$BACKEND/store/lists-settings" -H "x-publishable-api-key: $PUBLISHABLE_KEY"
curl "$BACKEND/store/lists?context=personal" -H "x-publishable-api-key: $PUBLISHABLE_KEY" -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "Content-Type: application/json" -d '{"title":"Running kit"}'
curl "$BACKEND/store/lists/LIST_ID/cart?context=personal" -H "x-publishable-api-key: $PUBLISHABLE_KEY" -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "Content-Type: application/json" -d '{"cart_id":"CART_ID","item_ids":["ITEM_ID"]}'
```

The last request is refused for an unknown/foreign/repeated item, a foreign/completed/Company-bound personal cart, an unavailable sales channel, or a failing native stock/price/purchase rule. A Company request also fails for revoked membership or a cart outside that Company. An unpublished template and a cross-owner list are unavailable.

Mutations are not idempotent replacement APIs. Copies create new lists; successful repeated cart additions accumulate quantities. On timeout or lost response, inspect persisted state before retrying. Do not convert an error or missing capability into a successful journey. See [contracts](contracts.md) for workflow boundaries.

## Durable Cart gestures

See [Cart intents](cart-intents.md) for the new authenticated `/:id/cart-intents` POST on both list prefixes: `{intent_id,cart_id,item_ids?}`, 200 completed /202 pending /409 conflict /503 unavailable. Use it for retryable gestures; legacy `/:id/cart` is still additive without deduplication.
