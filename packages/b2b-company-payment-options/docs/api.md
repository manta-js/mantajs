# HTTP API, middleware and business effects

Admin APIs use native User session/bearer/API key. Store APIs require Customer session/bearer and publishable key, current active-company membership and matching native order metadata **plus Core OrderContext**. Checks are fresh even for an existing token. Private/no-store responses are configured on custom payment routes. No public customer write API grants offers or records received funds.

| Endpoint suffix | Body/query and result | Contract |
| --- | --- | --- |
| Admin payment-term-templates GET/POST | POST `{code,label,terms}` → `{template}`; GET `{templates}` | Immutable code/version templates; no arbitrary history pagination |
| Admin payment-catalog GET/POST | POST `{methods:[{code,label,provider_id,kind,default_enabled,terms?,template_id?,provider_data?,instructions?}]}` → `{catalog,providers}` | Replaces catalog as new immutable version; max 20 unique codes; enabled providers required |
| Admin company payment-options GET/POST | POST `{methods:[{code,label,provider_id,kind,terms?,template_id?,provider_data?,instructions?}]}` → effective policy; GET adds `company_methods` | Explicit historical grant snapshot, author/time/version preserved |
| Admin company/draft payment-overrides GET/POST | POST `{overrides:[{code,enabled}]}` → `{override,effective}` | Omitted code inherits; false denies; draft writes refused after conversion |
| Store company payment-options GET | `resource_id?` draft ID (nonempty ≤200) → effective policy with `payment_options`, version and provenance | Rechecks ownership and technical providers; full token is freshness check, integer version is opaque |
| Store/Admin payment-schedule GET | → `{schedule,installments,requests,totals}` | Total/paid/remaining/reserved/authorized are distinct |
| Store installments/:installment_id/payment-requests POST | `{amount?,idempotency_key,data?}` → `{request:{id,status},amount,collection,session}` | Exact partial request; resume/cancel active request before creating another |
| Store requests/:request_id/authorize POST | `{}` → session/payment and schedule view | Generic native authorization then full capture of exact request; provider action/failure leaves debt/order intact |
| Admin installments/:installment_id/record-payment POST | `{amount,reference,idempotency_key}` → schedule/receipt result | Actual external funds only; retires awaiting request and records exact manual native capture |
| Admin events POST | `{event:'invoice'|'shipment',at:ISO,idempotency_key}` | Time requires timezone offset; resolves event dates once |
| Admin reconcile POST | Send `{}` → reconciled schedule view | Rereads native total/captures/refunds; adjusts unpaid tails, preserves accepted snapshot |
| Admin refund POST | `{payment_id,amount,idempotency_key}` | Amount positive number; calls native refund then reconciliation |
| Admin requests/:request_id/cancel POST | Send `{}` | Voids uncaptured request; preserves native financial evidence |
| Admin cancel POST | Send `{}` | Requires native order canceled before canceling schedule debt |

`payment-schedule` suffixes above sit under `/admin|store/b2b/companies/:company_id/orders/:order_id/`. Settings, grants and catalog endpoints use their full paths in the route inventory below. Keys are trimmed 1–120 characters matching `[a-zA-Z0-9_:.-]`; receipt reference 1–500. Monetary inputs are major units with currency precision, not cents. Request/event/receipt/refund keys identify an operation; retain them when retrying and refuse changed intent. The application must supply valid company/order IDs rather than trusting buyer-supplied scope.

Bank compatibility endpoints use generic Bank Transfer storage and policy: combined GET/POST `/admin/b2b/bank-transfer-settings`; company Store GET settings; company cart/order GET/POST proof; company-bound download; merchant GET proof collection and POST review `{action:'approve'|'reject',reason?}`. Proof body `{filename,content_base64}` supports PDF/PNG/JPEG ≤5 MiB, private binary downloads and frozen commercial digest. Review never captures funds; business receipts go through schedule record-payment. Bank must be installed for bank operations.

Native effects: `/store/*` guard protects company-bound native payment creation/authorization; company cart paths apply offer restrictions; `/admin/orders/*` and `/admin/b2b/orders/*` block fulfillment/shipment unless release policy permits. Preserve these guards when writing direct native workflows. Subscriptions reconcile `payment.captured`, `payment.refunded`, `order.updated`, `order.canceled`. Invalid body/provider/policy returns an invalid-data error, foreign/revoked company access is refused, conflicting keys or schedule signatures cannot silently replace accepted facts. PSP failure/3DS is an outcome requiring host handling, not proof of paid funds. No general pagination/sort/filter contract is exposed beyond documented `resource_id`.

## Exhaustive exported HTTP methods

The following inventory is generated from every `src/api/**/route.ts`. Paths use `:name` for dynamic segments. A file without a GET export does not create a collection GET. Handler names are implementation identifiers, not additional public endpoints.

| Method | Path | Handler |
| --- | --- | --- |
| GET | `/admin/b2b/bank-transfer-settings` | `adminSettings` |
| POST | `/admin/b2b/bank-transfer-settings` | `updateSettings` |
| GET | `/admin/b2b/companies/:company_id/orders/:order_id/bank-transfer-proof/:proof_id/download` | `adminDownload` |
| GET | `/admin/b2b/companies/:company_id/orders/:order_id/bank-transfer-proof` | `adminProofs` |
| POST | `/admin/b2b/companies/:company_id/orders/:order_id/bank-transfer-review` | `adminReview` |
| GET | `/admin/b2b/companies/:company_id/orders/:order_id/payment-overrides` | `adminPaymentOverrides` |
| POST | `/admin/b2b/companies/:company_id/orders/:order_id/payment-overrides` | `adminPaymentOverrides` |
| POST | `/admin/b2b/companies/:company_id/orders/:order_id/payment-schedule/cancel` | `adminCancel` |
| POST | `/admin/b2b/companies/:company_id/orders/:order_id/payment-schedule/events` | `adminEvent` |
| POST | `/admin/b2b/companies/:company_id/orders/:order_id/payment-schedule/installments/:installment_id/record-payment` | `adminManualPayment` |
| POST | `/admin/b2b/companies/:company_id/orders/:order_id/payment-schedule/reconcile` | `adminReconcile` |
| POST | `/admin/b2b/companies/:company_id/orders/:order_id/payment-schedule/refund` | `adminRefund` |
| POST | `/admin/b2b/companies/:company_id/orders/:order_id/payment-schedule/requests/:request_id/cancel` | `adminCancelRequest` |
| GET | `/admin/b2b/companies/:company_id/orders/:order_id/payment-schedule` | `adminSchedule` |
| GET | `/admin/b2b/companies/:company_id/payment-options` | `adminPaymentOptions` |
| POST | `/admin/b2b/companies/:company_id/payment-options` | `adminPaymentOptions` |
| GET | `/admin/b2b/companies/:company_id/payment-overrides` | `adminPaymentOverrides` |
| POST | `/admin/b2b/companies/:company_id/payment-overrides` | `adminPaymentOverrides` |
| GET | `/admin/b2b/payment-catalog` | `adminPaymentCatalog` |
| POST | `/admin/b2b/payment-catalog` | `adminPaymentCatalog` |
| GET | `/admin/b2b/payment-term-templates` | `adminTermTemplates` |
| POST | `/admin/b2b/payment-term-templates` | `adminTermTemplates` |
| GET | `/store/b2b/companies/:company_id/bank-transfer-settings` | `storeSettings` |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/bank-transfer-proof/:proof_id/download` | `storeCartDownload` |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/bank-transfer-proof` | `storeCartProofs` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/bank-transfer-proof` | `storeCartUpload` |
| GET | `/store/b2b/companies/:company_id/orders/:order_id/bank-transfer-proof/:proof_id/download` | `storeDownload` |
| GET | `/store/b2b/companies/:company_id/orders/:order_id/bank-transfer-proof` | `storeProofs` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/bank-transfer-proof` | `storeUpload` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/payment-schedule/installments/:installment_id/payment-requests` | `storePaymentRequest` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/payment-schedule/requests/:request_id/authorize` | `storeAuthorize` |
| GET | `/store/b2b/companies/:company_id/orders/:order_id/payment-schedule` | `storeSchedule` |
| GET | `/store/b2b/companies/:company_id/payment-options` | `storePaymentOptions` |

Inventory total: **33 method/path pairs**. No additional method is promised.

See [use cases](use-cases.md) for complete authorized and refusal recipes, [security](security.md) for trust boundaries, and [extensions](extensions.md) for direct server calls.

## Explicit refusal examples

Set `BASE_URL` to the disposable consumer URL and `ADMIN_TOKEN` to a real merchant token from that consumer. A request with no merchant credentials must fail authentication (401). An authenticated strict write with an unknown field must fail input validation (normally400), without changing data. Inspect status with `-i`; do not use `-f` when inspecting expected errors.

```sh
curl -i "$BASE_URL/admin/b2b/payment-catalog"
curl -i "$BASE_URL/admin/b2b/payment-catalog" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"unexpected_field":true}'
```

These examples cover authentication/body refusal. Resource ownership, revoked membership, wrong-state and retry conflict cases in [use cases](use-cases.md) must be exercised with that application's synthetic fixture IDs; a syntax check alone cannot prove those refusals.

## Additional validation and native-route scope

Template code matches `[a-z][a-z0-9_]{0,49}`; label is trimmed 1–100. GET templates returns at most 1000 ordered by code ascending/version descending. A template definition cannot reference another template; an option chooses either `template_id` or inline `terms`, never both. Terms support 1–120 uniquely coded installments, exactly one fixed amount or positive integer share per installment, optional provider per installment and due days 0–36500. Fixed event requires a timezone-aware ISO date; other events reject date. Currency codes are lowercase 3-letter strings. Shares distribute the remainder after fixed amounts, with final-share rounding remainder; explicit excessive currency precision is rejected.

The global `/store/*` middleware specifically recognizes `/store/payment-collections/:id/...`. If the collection is linked to an order with Core OrderContext, an accepted schedule or company metadata, it refuses access and directs callers to the scoped schedule API. Unlinked collections and unrelated native routes continue. Company cart policy is applied separately. Do not claim this middleware protects arbitrary direct native financial service calls.

## Monetary authority

Explicit amounts use native major currency units with the currency's precision (for example EUR 100.25 is 100 euros and 25 cents, not 100.25 cents). Native calculated totals and native financial movements are rounded half up to currency precision before comparison/allocation; explicit buyer/merchant amounts with excessive decimal precision are rejected. JPY has no fractional unit and BHD uses three decimals. Fixed installments consume their amounts first; shares are arbitrary positive integer weights, not necessarily percentages, over the remaining total. The final share receives the rounding remainder so installments sum to the exact native total.

`confirmation:'authorization'` requires authorization of all amounts due at confirmation; `'commitment'` permits genuinely outstanding funds. `release:'paid'` requires real net captures before fulfillment; `'commitment'` allows release on commercial agreement. Reserved/authorized request balances are not paid. Reviewing proof, accepting an agreement or deleting schedule bookkeeping cannot create/reverse a native capture.
