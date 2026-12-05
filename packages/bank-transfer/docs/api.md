# HTTP API, middleware and business effects

Every custom `/admin` route requires native User session/bearer/API key; every custom `/store` route requires Customer session/bearer plus the host's publishable key. Personal cart/order ownership uses native `customer_id`, and company-marked resources are refused. Responses are private/no-store. Invalid strict bodies fail before persistence; unauthenticated, foreign-owned, missing and invalid-state resources are refused through Medusa errors. Do not make UI logic depend on human error wording.

| Family | Input and response | Effects and retry |
| --- | --- | --- |
| GET settings, Admin or Store | No body → `{bank_transfer_settings}` | Current generic settings; no pagination |
| POST Admin settings | `{enabled?,instructions?,proof_required?}` → `{bank_transfer_settings}` | Replaces settings under settings lock; defaults true/empty/false; instructions trimmed ≤2000 |
| GET cart | Cart path ID → `{cart,proofs,bank_transfer,bank_transfer_settings}` | Completed cart may include resolved order view; receiving reference/instructions reflect session snapshot |
| POST cart payment-session | `{provider_id?}` (default `pp_bank-transfer_bank`, must match bank prefix) | Returns `{session,cart}`; creates/refreshes trusted native session; no capture |
| POST cart/order proof | `{filename,content_base64}` → 201 `{proof}` | Filename 1–180; decoded ≤5 MiB PDF/PNG/JPEG checked by content; proof stores digest; replacement requires policy state |
| GET proof download | Bound resource and proof IDs | Binary with MIME, attachment name and nosniff; no public URL |
| GET Store order | Order ID → `{order,bank_transfer,proofs,bank_transfer_settings}` | Public order projection removes metadata/payment collections |
| GET Admin order | Same envelope with merchant native order | Ensures personal submission where appropriate |
| GET Admin list | No pagination/filter parameters → `{bank_transfers}` | Most recent 100 committed submissions, descending creation |
| POST Admin review | `{action:'approve'|'reject',reason?}` → `{bank_transfer}` | Reason ≤1000; commercial review only; never a receipt |
| POST Admin receipts | `{amount,reference,idempotency_key}` | Positive number/decimal string in major units; reference trimmed 1–500; key 1–120 `[a-zA-Z0-9_:.-]`; returns `{receipt,bank_transfer}`; personal receipt via native manual payment; business funds must use schedule receipt API |

Proof creation is not an idempotent upload API: do not resend blindly after an uncertain response; reread proofs. Receipt keys must be retained across network retries; changed payloads under the same key are refused. Concurrent receipt/checkout operations use resource/native locks and native monetary ledger checks; overpayment is refused.

The middleware intercepts `POST /store/carts/:id/complete` only for an active bank session. It authenticates and checks personal ownership before using bank completion; other native checkouts continue. Company carts delegate to Core if installed, otherwise refuse. Middleware on `/admin/orders/*` and `/admin/b2b/orders/*` prevents fulfillment/shipment bypass of the bank release gate. Custom server callers must use the bank workflow and preserve that release gate; middleware cannot secure an arbitrary direct service call.

## Recover a completed cart after a receipt

While its Bank session is active, repeating native cart completion returns the same Order through the Bank completion middleware. After recording funds, native payment reconciliation can cancel/replace that session or collection. The middleware then delegates to native Medusa; on the qualified 2.23.0 path, repeating `POST /store/carts/:id/complete` can return400 `invalid_data` because no active payment session remains. This refusal does not mean the existing Order disappeared and is not an instruction to create another cart or charge again.

Recover with authenticated `GET /store/bank-transfers/carts/:cart_id`. For a completed cart it returns the resolved existing Order and its Bank state, after current Customer ownership checks. Preserve the original cart/order IDs and receipt key. Receipt replay remains idempotent on that key; do not recreate a receipt under a new key after an uncertain response. Company-scoped Core completion has its own replay contract and is a separate path.

## Exhaustive exported HTTP methods

The following inventory is generated from every `src/api/**/route.ts`. Paths use `:name` for dynamic segments. A file without a GET export does not create a collection GET. Handler names are implementation identifiers, not additional public endpoints.

| Method | Path | Handler |
| --- | --- | --- |
| GET | `/admin/bank-transfer-settings` | `adminSettings` |
| POST | `/admin/bank-transfer-settings` | `updateSettings` |
| GET | `/admin/bank-transfers/orders/:order_id/proof/:proof_id/download` | `adminDownload` |
| POST | `/admin/bank-transfers/orders/:order_id/receipts` | `adminReceipt` |
| POST | `/admin/bank-transfers/orders/:order_id/review` | `adminReview` |
| GET | `/admin/bank-transfers/orders/:order_id` | `adminOrder` |
| GET | `/admin/bank-transfers` | `adminList` |
| GET | `/store/bank-transfer-settings` | `storeSettings` |
| POST | `/store/bank-transfers/carts/:cart_id/payment-session` | `storePaymentSession` |
| GET | `/store/bank-transfers/carts/:cart_id/proof/:proof_id/download` | `storeDownload` |
| POST | `/store/bank-transfers/carts/:cart_id/proof` | `storeUpload` |
| GET | `/store/bank-transfers/carts/:cart_id` | `storeCart` |
| GET | `/store/bank-transfers/orders/:order_id/proof/:proof_id/download` | `storeDownload` |
| POST | `/store/bank-transfers/orders/:order_id/proof` | `storeUpload` |
| GET | `/store/bank-transfers/orders/:order_id` | `storeOrder` |

Inventory total: **15 method/path pairs**. No additional method is promised.

See [use cases](use-cases.md) for complete authorized and refusal recipes, [security](security.md) for trust boundaries, and [extensions](extensions.md) for direct server calls.

## Explicit refusal examples

Set `BASE_URL` to the disposable consumer URL and `ADMIN_TOKEN` to a real merchant token from that consumer. A request with no merchant credentials must fail authentication (401). An authenticated strict write with an unknown field must fail input validation (normally400), without changing data. Inspect status with `-i`; do not use `-f` when inspecting expected errors.

```sh
curl -i "$BASE_URL/admin/bank-transfer-settings"
curl -i "$BASE_URL/admin/bank-transfer-settings" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"unexpected_field":true}'
```

These examples cover authentication/body refusal. Resource ownership, revoked membership, wrong-state and retry conflict cases in [use cases](use-cases.md) must be exercised with that application's synthetic fixture IDs; a syntax check alone cannot prove those refusals.
