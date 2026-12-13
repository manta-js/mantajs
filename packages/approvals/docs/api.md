# Approvals HTTP contract

All money fields are exact decimal strings. Read operations never reserve or mutate. Lists default to `limit=20&offset=0`, accept 1..100 and 0..100000 respectively, and return `{approvals|policies,count,limit,offset}`. Filters apply before count and page. Invalid bounds, status or order return invalid_data. Native authentication and Company resource authorization are mandatory.

## Store /store/b2b/companies/:company_id

- GET `/carts/:cart_id/approval`: `{role,buyer_id,can_place,approval_required,currency_code,amount,period,limit,committed,reserved,remaining,request,blocked_reason?}`. Admin `limit`/`remaining` are null. Employee fields describe only the current Buyer. Another requester exposes only `{id,status,buyer_id}` and `another_requester`. A nonresumable native payment attempt blocks placement (`payment_reconciliation`). Approval and the current policy still gate an otherwise resumable payment. No amounts, roles, attempt keys or receipt IDs are trusted from the client.
- GET `/approvals`: filters `status,buyer_id,q,order,limit,offset`; Employee Buyer is forced to self, Admin can filter Company requesters. `q` searches request/cart reference and snapshot text. Order whitelist `created_at,-created_at,amount,-amount,status,-status`; default -created_at. Amount order uses numeric comparison.
- GET `/approvals/:id`: `{approval}`; own Employee or Company Admin only.
- POST `/approvals`: `{cart_id}`; returns `{approval}` with status201. Native server candidate only, active candidate retries reuse its request; terminal requests can create a new generation.
- POST `/approvals/:id`: `{status:"approved"|"rejected"|"invalidated"}`. Distinct Company Admin decides; authorized requester/Admin invalidates under Cart locks.
- GET `/approval-policies`: filters `buyer_id,currency_code,limit,offset,order` (created_at only). Employees see self. Returns exact `limit`, version and timestamps plus batch-enriched Buyer and Company.
- POST `/approval-policies`: `{buyer_id,currency_code,limit}`. Company Admin only; target must be an active Company Employee. Currency is lowercase ISO-style three letters, limit exact nonnegative supported decimal.

Approval DTO fields: `id,company_id,buyer_id,customer_id,cart_id,type,status,amount,currency_code,snapshot,snapshot_hash,period,policy_version,policy_limit?,handled_by,handled_at,invalidated_by,invalidated_at,consumed_order_id,created_at,updated_at,company,buyer,handled_by_buyer,invalidated_by_buyer`. No storage `data` wrapper or reservation/receipt secrets. Snapshot items expose exact string prices/totals and native title/variant/SKU/quantity when available.

Enrichment is batched per page. Company is `{id,name}`; Buyer is `{id,first_name,last_name,role,active}`. Historical missing relations are null. Existing policies for inactive or promoted Buyers remain visible; editing them is refused.

## Merchant Admin

GET `/admin/approvals` uses the same approval list contract plus `company_id`. GET `/admin/approvals/:id` returns `{approval,activity,notifications}`. Activity: `{event,at,actor}` from persisted request/decision/invalidation facts; actor has Buyer name fields. Notifications: `{event,status,attempts,total_attempts,last_error,next_attempt_at,updated_at}`, with sanitized errors and no recipient addresses or provider secrets. `sent` means provider submission.

GET/POST `/admin/b2b/companies/:company_id/approval-policies` use the policy contract scoped to the path Company. Read requires native `b2b_company:read`; write requires `b2b_company:update`, plus global merchant context. POST `/admin/approvals/:id/notifications/retry` has the same update permission and returns `{queued}`. There is no merchant decision endpoint.

See the [English](guide.en.md) and [French](guide.fr.md) guides for UTC periods, free purchases, credit financing, holds, configuration and failure recovery. These are HTTP APIs, not a claim that the documentation MCP can execute B2B operations.
