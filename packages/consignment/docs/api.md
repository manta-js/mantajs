# HTTP API, middleware and business effects

Every `/admin/consignment*` route requires native merchant User session/bearer/API key. No Store endpoint is shipped. Mutations use workflows, actor comes from auth context and company from the verified Store link. Unknown fields are rejected by strict bodies. Recheck Store–Company identity for every mutation; snapshots keep historical partner/actors/line names.

| Family under `/admin/consignment` | Input/response | Effects |
| --- | --- | --- |
| GET/POST stores | POST `{company_id,stock_location_id}` (trimmed 1–200) → `{store}`; GET `{stores,count}` | Attach native location to one company; rejects web associations |
| GET stores/:id | → `{store}` | Current verified link |
| GET stores/:id/stock | → `{stock}` | Native Inventory current levels |
| GET stores/:id/operations | → `{requests,reports,operations,count}` | Merged requests/sales/returns/counts, creation descending |
| GET variants | `q?` trimmed ≤200; `return_store_id?` / `count_store_id?` → `{variants}` | Generic search title/SKU/product title capped 30 variants/100 title candidates; store search pages to 30 supported levels or EOF |
| GET warehouses | Native eligible warehouses and default | Named native locations; no stock authority duplication |
| POST requests | `{stock_location_id,operation_key,lines:[{variant_id,quantity}]}` →201 `{request}` | Draft deposit request |
| GET requests and requests/:id | `{requests,count}` / `{request}` | No page/filter/sort parameters supported |
| POST requests/:id/submit, approve, cancel | `{}` → `{request}` | State transition; cancellation before logistics only |
| POST requests/:id/reject | `{reason}` trimmed 1–2000 → `{request}` | Records merchant decision |
| POST requests/:id/prepare | `{source_location_id?}` → `{request}` | Reserves warehouse and creates native fulfillment |
| POST requests/:id/ship, receive | `{}` → `{request}` | Debit warehouse / credit store; full movement only |
| POST sales-reports | Request creation shape + `period_start,period_end` →201 `{report}` | Inclusive real UTC calendar dates `YYYY-MM-DD`, start ≤end |
| GET sales-reports/:id | `{report}` | No collection GET is exported in this edition; use Store operations |
| POST sales-reports/:id/validate | `{}` → `{report}` | Native pending Order, single stock debit, native delivered manual Fulfillment |
| POST returns | Request creation shape →201 `{return}` | Unsold reverse movement |
| GET returns and returns/:id | `{returns,count}` / `{return}` | No page/filter/sort inputs |
| POST returns/:id/prepare | `{target_location_id?}` → `{return}` | Reserves store and native return-only shipping arrangement |
| POST returns/:id/ship, receive | `{}` → `{return}` | Debit store / credit warehouse |
| POST counts | `{stock_location_id,operation_key,lines:[{variant_id,counted}]}` →201 `{count}` | Freezes actual server audit instant and Expected stocked quantities |
| GET counts and counts/:id | `{counts,count}` / `{count}` | Immutable audit facts |
| POST counts/:id/validate | `{}` → `{count}` | Checks inventory fingerprint/reservations then adjusts once; variance→to_reconcile |
| POST counts/:id/explain | `{reason}` trimmed 1–2000 → `{count}` | Human explanation, resolves variance without another adjustment |

Request/Return/Sales keys are UUIDs. Count key is a nonempty string ≤200 (UUID recommended). Lists accept1–100 distinct supported variants; quantity positive integer ≤2147483647; counted integer0–2147483647. Same key/canonical content returns original operation; changed content conflicts (Request/Return use 400; Sales/Count 409). Wrong-state actions fail. Creation date/count Expected/company/actor are never buyer-controlled. API collection reads are not a scalable paginated export service.

Native-route middleware coordinates Admin inventory level create/batch/update/delete, Inventory item delete, and native Order fulfillment create/cancel using item/location locks, preserving native validators and handlers. Arbitrary jobs/native services/reservation writers must cooperate; direct calls do not inherit HTTP middleware protection. Counts reject unfinished shipments/receipts and unresolved pending sales effects. New sales starting at/before a validated Count UTC day are refused even after Explain. A completed same-key replay and recovery of already-created native orders precede that cutoff check.

## Exhaustive exported HTTP methods

The following inventory is generated from every `src/api/**/route.ts`. Paths use `:name` for dynamic segments. A file without a GET export does not create a collection GET. Handler names are implementation identifiers, not additional public endpoints.

| Method | Path | Handler |
| --- | --- | --- |
| POST | `/admin/consignment/counts/:id/explain` | `route handler` |
| GET | `/admin/consignment/counts/:id` | `route handler` |
| POST | `/admin/consignment/counts/:id/validate` | `route handler` |
| POST | `/admin/consignment/counts` | `route handler` |
| GET | `/admin/consignment/counts` | `route handler` |
| POST | `/admin/consignment/requests/:id/approve` | `route handler` |
| POST | `/admin/consignment/requests/:id/cancel` | `route handler` |
| POST | `/admin/consignment/requests/:id/prepare` | `route handler` |
| POST | `/admin/consignment/requests/:id/receive` | `route handler` |
| POST | `/admin/consignment/requests/:id/reject` | `route handler` |
| GET | `/admin/consignment/requests/:id` | `route handler` |
| POST | `/admin/consignment/requests/:id/ship` | `route handler` |
| POST | `/admin/consignment/requests/:id/submit` | `route handler` |
| POST | `/admin/consignment/requests` | `route handler` |
| GET | `/admin/consignment/requests` | `route handler` |
| POST | `/admin/consignment/returns/:id/prepare` | `route handler` |
| POST | `/admin/consignment/returns/:id/receive` | `route handler` |
| GET | `/admin/consignment/returns/:id` | `route handler` |
| POST | `/admin/consignment/returns/:id/ship` | `route handler` |
| POST | `/admin/consignment/returns` | `route handler` |
| GET | `/admin/consignment/returns` | `route handler` |
| GET | `/admin/consignment/sales-reports/:id` | `route handler` |
| POST | `/admin/consignment/sales-reports/:id/validate` | `route handler` |
| POST | `/admin/consignment/sales-reports` | `route handler` |
| GET | `/admin/consignment/stores/:id/operations` | `route handler` |
| GET | `/admin/consignment/stores/:id` | `route handler` |
| GET | `/admin/consignment/stores/:id/stock` | `route handler` |
| GET | `/admin/consignment/stores` | `route handler` |
| POST | `/admin/consignment/stores` | `route handler` |
| GET | `/admin/consignment/variants` | `route handler` |
| GET | `/admin/consignment/warehouses` | `route handler` |

Inventory total: **31 method/path pairs**. No additional method is promised.

See [use cases](use-cases.md) for complete authorized and refusal recipes, [security](security.md) for trust boundaries, and [extensions](extensions.md) for direct server calls.

## Explicit refusal examples

Set `BASE_URL` to the disposable consumer URL and `ADMIN_TOKEN` to a real merchant token from that consumer. A request with no merchant credentials must fail authentication (401). An authenticated strict write with an unknown field must fail input validation (normally400), without changing data. Inspect status with `-i`; do not use `-f` when inspecting expected errors.

```sh
curl -i "$BASE_URL/admin/consignment/stores"
curl -i "$BASE_URL/admin/consignment/stores" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"unexpected_field":true}'
```

These examples cover authentication/body refusal. Resource ownership, revoked membership, wrong-state and retry conflict cases in [use cases](use-cases.md) must be exercised with that application's synthetic fixture IDs; a syntax check alone cannot prove those refusals.

## Collection bounds and response records

Requests, sales queries used in Operations and returns read the newest 1000 records by `created_at` descending. Counts internally page 100 by ID until exhaustion; no client cursor is exposed. Operations merges those family results and sorts by creation descending, so its count is the returned set, not a global paginated total. Store links/current stock use native Query defaults. Warehouse result is `{warehouses,default_source_id}` (up to 1000 queried locations), excluding deposit stores. Do not infer unlimited completeness from a count field.

Store is `{id,name,company,last_sales_period}` where period start/end are UTC day strings. Stock entries are `{product,variant,quantity}` with native stocked quantity (not available minus reservations). Request records contain IDs/status/dates/company/store/creator/lines/approval/rejection/cancellation and native shipment; detail adds preparation source and `logistics_started`. Sales report records contain frozen company/store/declarant/lines, inclusive period days and native `order|null`. Return status is derived from native Fulfillment timestamps (`draft|prepared|shipped|received`), with frozen snapshot and logistics detail. Counts contain frozen snapshot, audit/validation/explanation facts and `draft|to_reconcile|resolved` status. These projections are merchant views, not interchangeable raw model writes.
