# API reference

All routes are additional routes; cart metadata cannot configure the policy. Responses set `Cache-Control: private, no-store`. Authentication is native Medusa. Admin GET requires `store:read`, POST `store:update` when native RBAC is enabled. Without RBAC, an authenticated merchant User is the privileged administrator. Admin authentication accepts native User sessions/JWTs and native secret API keys through HTTP Basic authentication. Publishable keys, deleted keys and keys whose native revoked_at deadline has passed are refused. Secret keys sent as Bearer tokens are not supported. An authenticated Store Customer cannot use the write endpoint.

## Read policy and history

`GET /admin/b2b/purchase-rules?scope=shop&scope_id=default&currency_code=eur&limit=20&offset=0`

Query: scope enum shop/company/cart, scope_id identifier (Company or Cart ID, `default` for shop), lowercase three-letter currency. limit 1..100 defaults20; offset >=0 defaults0. Unknown or malformed fields are rejected. History is ordered version DESC; other sort/filter parameters are not supported.

Response 200: `{ "policy": null, "history": [], "count": 0, "limit": 20, "offset": 0 }`, or policy/history rows as described in [data](data.md). History includes merchant IDs and reasons and is never exposed by Store.

## Set a minimum or exception

`POST /admin/b2b/purchase-rules`

```json
{"scope":"shop","scope_id":"default","currency_code":"eur","amount":"100","expected_version":0,"reason":"Wholesale minimum","request_key":"minimum-store-eur-v1"}
```

Response 200 `{ "policy": { "id": "pminv_...", "amount": "100", "version": 1 } }` (additional data/audit fields are included; policy amounts are canonical decimal strings to preserve precision). Reuse the returned version as expected_version for the next change. To set a Company override use scope company and the actual Company ID. To approve a small cart use scope cart, the actual cart ID, and amount `"0"` or a lower amount, with a reason. To restore inheritance send amount null. actor_id and actor_type are derived from authentication: supplying either in the body is rejected. Audit rows identify actor_type user or api-key and the real actor ID; an API key is never attributed to its creator User.

Amount accepts a nonnegative decimal string (recommended) or finite number, maximum12 decimal places and bounded length. Exponential/malformed values fail. request_key is 1..150 letters/digits/underscore/dot/colon/hyphen; reason is nonempty and <=1000 characters. IDs contain letters/digits/underscore/hyphen. Unknown fields fail strict validation. Write effects: append one audited row, no cart mutation, notification, proposal or order.

Failures: 400 malformed input or currency mismatch; 401 missing/wrong actor; 403 native permission denial or wrong Company context; 400 NOT_ALLOWED for inactive/mismatched cart context or a completed-cart exception; 404 missing resources; 409 stale version or request-key conflict. A completed-cart exception is refused. An identical retry returns the row without another version. Reload on 409 before deciding a new write; never retry with a guessed version.

## Store evaluation

`GET /store/b2b/companies/:company_id/carts/:cart_id/purchase-rules`

Requires authenticated Customer, current active Buyer membership, active Company and matching durable Core cart attribution. A publishable key alone is insufficient. Customer sessions that lost membership are refused. Does not reveal reasons, actors or history.

```json
{"minimum":{"allowed":false,"currency_code":"eur","merchandise_amount":"80","minimum_amount":"100","missing_amount":"20","source":"shop","policy_version":1,"basis":"merchandise_after_discounts_excluding_tax_shipping"}}
```

The storefront can display the missing amount, but cannot set a waiver. This GET is informative; validation is repeated server-side at checkout. An insufficient cart is refused with HTTP 400 (`NOT_ALLOWED`, code `purchase_minimum_not_met`) before Order creation. This is a business refusal, distinct from a 403 authorization failure. A merchant can approve a cart-specific lower minimum or zero waiver, then the Customer can retry the same cart. No Store write route is supplied. Native complete-cart validation and Core Company completion must both run the registry validator; pin and verify the Core version in [compatibility](compatibility.md).


## Secret API-key requests

Native Medusa creates API keys. Use a secret key with HTTP Basic authentication; its ID alone is not a credential. For example, in a configured synthetic environment:

```sh
curl --user "${ADMIN_SECRET_API_KEY}:" \
  "${MEDUSA_BACKEND_URL}/admin/b2b/purchase-rules?scope=shop&scope_id=default&currency_code=eur"
```

The native authentication middleware verifies the token, then the plugin rechecks current key metadata by ID. Only id, type, revoked_at and deleted_at are requested; no token or salt is stored in policy history. The native API-key contract schedules expiry using a future revoked_at (via revoke_in), not an expires_at field: the key remains valid strictly before that deadline. A revoked key cannot replay an old request either; use an authorized active identity to read history.

When native RBAC is enabled, the original api-key context is delegated unchanged to native authorization. No creator-User impersonation or role inheritance is added. The application's native key-role configuration must grant store:read or store:update as appropriate; verified key identity alone does not bypass RBAC.

Both generic Admin methods require an unscoped native RBAC context when RBAC is installed. Company-scoped store grants are refused, including requests filtered to shop, Company or cart. See [security](security.md).


The [source-reconciled route inventory](api-route-inventory.md) enumerates exported methods and alias delegation. Counts are structural evidence only.
