# Confirm one Cart addition once

For company-scoped Store requests, send the selected company ID in `X-Manta-Company-Id`.

[API](api.md) · [French guide](guides/fr/cart-line-item-intents.md)

A browser can resend an identical POST after losing its response, even when the customer clicked only once. Give each explicit add gesture a UUID before sending it, and keep that UUID on transport retries. A new intentional addition uses a new UUID. Establish the signed Cart reference before the first line write.

Core supplies `POST /store/b2b/carts/:cart_id/line-item-intents`. The updated application backend supplies `POST /store/carts/:id/line-item-intents` for native personal/guest Carts, including when no Core module is enabled. The personal endpoint refuses Company Carts in mixed applications. Older backends lack these endpoints: do not fall back to an unprotected addition.

Both accept this strict body, without prices, actor, role or Company overrides:

```json
{"intent_id":"9ef815d4-0b4d-40e6-a3dd-205ba2bac643","items":[{"variant_id":"variant_example","quantity":2}]}
```

Use 1–100 lines and integer quantities 1–10000. Duplicate variants combine into one delta, bounded to 10000 per variant. UUID case and line order are normalized. The server binds the intent to the authenticated actor, authorized Cart/workspace and normalized delta. Reusing an intent for another input returns 409. Company membership and current mutation guards are checked before cached replies; the existing Company workflow retains its pricing, inventory and policy checks under the Cart lock. Cart creator identity does not replace active Buyer membership. Adding lines grants no permission to place or pay for an order.

| Response | Meaning |
| --- | --- |
| 200 `{intent_id,status:"completed",cart}` | The matching operation completed; check the returned intent and Cart IDs. |
| 202 `{intent_id,status:"pending"}` | The operation is unconfirmed and may require reconciliation. This does not promise a live worker; no Cart or successful mutation is claimed. |
| 409 | Input binding conflict or failed operation. Refresh before deciding on another action. |
| 503 `cart_intent_unavailable` | The required durable provider/configuration or execution binding is unavailable. |

The new path requires the effective native Redis Workflow Engine and an explicitly default native Redis locking provider. Their Redis URLs must be configured privately. Unknown or in-memory configurations fail closed; legacy line-item routes remain unchanged. No BFF cache or direct Redis client is introduced.

A stored operation that is not definitively done is never resumed by this API, including after an interruption or failure. Inspect its actual Cart and workflow state before a separate explicit reconciliation. Do not generate a fresh intent merely to retry an unknown addition. Generic Admin workflow run/continuation endpoints cannot invoke either intent wrapper; dedicated routes own the binding and authorization.

The wrapper sets `store:true`, `idempotent:true` and retention of 86400 seconds. The configured replay window is 24 hours, not an indefinite guarantee. After execution cleanup the same transaction key can start again; do not retain unresolved automatic retries beyond that window. See the [native execution-retention contract](https://docs.medusajs.com/learn/fundamentals/workflows/store-executions). Workflow receipts and original inputs stay server-side. This route does not create a PSP session or change personal Customer profiles.
