# HTTP API

All responses use `Cache-Control: private, no-store`. Admin calls require native authenticated merchant session/bearer/secret API key and store read/update permission. Actor identity is derived from authentication, never accepted in body. Store calls require a currently active Company Buyer and current cart ownership/context.

| Method | Route | Effect |
| --- | --- | --- |
| GET | `/admin/b2b/purchase-rule-lists?limit=20&offset=0` | Latest version per rule, paginated; `rules,count,limit,offset` |
| GET | `/admin/b2b/purchase-rule-lists?rule_key=KEY&limit=20&offset=0` | Audited versions and actors/reasons in `history` |
| POST | `/admin/b2b/purchase-rule-lists` | Append one audited rule version |
| GET/POST | `/admin/b2b/purchase-rules` | Existing scoped amount policies and history |
| GET | `/store/b2b/companies/:company_id/purchase-rules?product_id=ID` | Inherited product lot (deprecated query); add `variant_id=ID` for the exact variant lot. Returns `quantity_multiple`, source/key/version and `aggregation: variant` |
| GET | `/store/b2b/companies/:company_id/purchase-rules?variant_ids[]=ID&variant_ids[]=ID` | Up to 100 variant IDs; one native variant lookup and one rule evaluation. Optional `product_id` constrains every variant to that product. Returns `aggregation: variant` and `variants` with canonical `product_id`, `variant_id`, `quantity_multiple`, `enabled`, source/key/version; no quantity verdict |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/purchase-rules` | Effective `minimum` amount plus `quantities` per variant |

List write body example:

```json
{"rule_key":"wholesale_bolts","name":"Wholesale bolts","kind":"quantity","product_id":"prod_bolts","variant_id":"variant_bolts_m","currency_code":null,"audience":"groups","audience_ids":["group_wholesale"],"value":"6","expected_version":0,"reason":"Warehouse handling","request_key":"merchant-change-1"}
```

Kinds: `quantity` requires product and null currency; `amount` requires null product and lowercase3letter currency. Audience: `default`, `all_b2b`, `groups`, `companies`. Groups/companies require1..1000 IDs; other audiences require an empty array. `value` is decimal string/finite nonnegative number or null. Quantity lot must be a positive safe integer. An optional nullable `variant_id` must belong to `product_id`, verified with native Query. Amount rules cannot specify a variant. Default rule keys are derived server-side from kind/product/variant/currency to prevent duplicate defaults. For edits, use the returned key and expected current version. Kind/product/variant/currency/audience cannot change under an existing key. Set value null to inherit while retaining audit.

Legacy amount write body: `scope` shop/company/cart, `scope_id` default/company/cart ID, `currency_code`, `amount`, `expected_version`, `reason`, `request_key`. GET uses scope/scope_id/currency and optional limit/offset. Cart exceptions require an uncompleted active Company cart and matching currency. All writes retain actor/type/reason/version; duplicate identical request keys replay; changed keys or stale versions conflict409.

`purchase_quantity_multiple_not_met` refuses a variant quantity not divisible by its lot, with variant/lot/received and rule version. DTOs expose `quantity_multiple` and `aggregation: variant`; deprecated `minimum_quantity` is only an alias for the multiple, never an aggregated minimum. `purchase_minimum_not_met` refuses checkout with minimum/missing amount. No automatic quantity changes occur.

Admin list responses retain nullable `variant_id`, so edits preserve the exact variant identity. Batch Store reads deduplicate IDs, reject unknown variants or an inconsistent product, and preserve the single-variant API. Batch values are guidance; cart mutation and checkout validate the actual quantities again.

Store guidance requires the native publishable-key context. Both batch and legacy product/variant reads query only published products linked to the key's allowed sales channels; an optional `sales_channel_id` can narrow that set. An empty/missing key context, hidden or unknown variant is refused before rule metadata is returned. Batch visibility is included in the evaluator's single native graph query. Trusted backend cart validation does not infer a Store key from client input.


Accepted negotiated offers use Core routes, not a Draft disguised as a Cart. `POST /store/b2b/companies/:company_id/propositions/:proposition_id/accept` (or `quotes/:quote_id/accept`) records commercial agreement with `order:null`. The subsequent Core `/confirm` invokes this plugin’s typed Draft quantity and amount validation before native stock, payment or conversion. Both Company Buyer Admin and Employee obey these rules; actor, Company, quantities and monetary amounts are reloaded server-side. The plugin adds no Store conversion endpoint for non-negotiated Drafts.

Draft placement errors use the same `purchase_quantity_multiple_not_met` and `purchase_minimum_not_met` codes. Cart-specific exceptions remain Cart-only. A converted Order finalization resumes original receipts and does not create another purchase validation or quota hold. Merchant User manual Admin operations remain privileged explicit workflows.
