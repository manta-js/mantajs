# Approvals for Manta

Optional Medusa 2.23.1 plugin adapted from the official Medusa B2B starter
(commit `4fbf7f5c9e36ef95efa39ed2620192acd256aa6d`); see NOTICE.md and MIT LICENSE.
It preserves native Approval / ApprovalStatus / ApprovalSettings models and
create/update workflow structure, with Company-scoped budget and durable writes.

Core owns **Company admin** / **Employee** membership roles. Admin buys directly,
without quota or self-approval. Only Employee autonomy is limited. An Employee
limit of `0` grants no autonomous checkout, including zero-total carts. A positive
limit permits monthly spending up to the exact available amount; exceeding it
requires a distinct active Company Admin's approval. `sales_manager` remains a
persisted type for future compatibility and is not an active V1 decision path.

## Integration boundary

Install `@mantajs/approvals` and the `approval` native Medusa module, then migrate.
The module exports privileged persistence operations. Resolve active membership
from Core at HTTP/workflow boundaries: never pass request `role`, amount or
snapshot into these operations. The supplied Store/API extension adapters reload
Company and Buyer roles on every call; role is never stored on Customer identity.
All Core Buyers default to Admin, so installing the plugin changes no existing
Admin's rights. Core alone refuses Employee placement without an explicit provider.

The plugin loader registers `createApprovalsExtension()` with Core 1.2 automatically.
The native resolver reloads the authorized Company cart and current Buyer. Company
carts remain shared: the historical cart creator is not a private-cart ACL. The
requester is the authenticated Buyer, whose Company must match the cart binding.

The budget amount is **native cart total + native credit_line_total**, calculated
with Medusa MathBN, after discounts/taxes/shipping and before credit financing.
It is an exact nonnegative decimal string in native currency units, up to 12
fractional digits (the financial candidate is being extended to 20). Client totals and metadata never supply this amount. Native
snapshots capture commercial items, shipping, addresses, currency and scoped
requester identity; payment sessions, credit lines and volatile cart timestamps
are excluded so funding changes do not change the purchase being approved.
A cloned canonical snapshot hash detects changed commercial conditions. The
server selects the scoped approved request and the ledger verifies its exact
snapshot, policy version, month and single execution before reservation.

Store approval submission and checkout use this resolver by default. To customize
both, register a trusted `approvalPlacementResolver` in the application container;
it receives nullable checkout fields on request submission and must reload native
resources itself. Programmatic composition can still call
`createApprovalsExtension({resolvePlacement,isEnabled})`; do not register a second
extension with the same ID alongside the plugin loader. Custom resolvers retain
the responsibility for resource scope, exact amount and complete snapshots.

`authorizeEmployeePlacement` is a read-only preflight returning explicit true only
for eligible Employee checkout. `prepareCheckout` rechecks under the budget lock
and reserves; Core invokes `completeCheckout` or compensation. Disabling the
extension refuses new Employee placement; historical receipts still complete or
compensate safely. Admin checkout remains unlimited.

Supported settlement integration is `cart.complete`. Employee `order.create`,
draft conversion and quote conversion are refused by this adapter until their
server amount/snapshot and prepare/complete/compensate lifecycle are qualified.
Accepting a commercial offer and placing its order remain distinct Core effects.

## Monthly accounting and safety

Budget key: Company + Buyer + currency + UTC calendar month. No cross-currency
conversion. Exact decimal arithmetic, PostgreSQL policy advisory lock followed by
budget row lock, and unique placement keys prevent concurrent double spending.
Policy changes serialize against reservations. Held amounts count toward usage;
placement commits them. Workflow rollback releases only its receipt generation;
a stale compensation cannot release a retry. The `compensatePlacement` operation
is for native workflow rollback, never an arbitrary order-cancellation refund.
No automatic month-reset job, reservation TTL or committed-spend refund exists.

Pending and approved candidates are immutable until invalidated. Integrate
`approvalService.assertCartMutable(cart_id)` under Core's cart mutation locks for
**every** item/address/shipping/promotion mutation. The extension exposes `authorizeCompanyAction` for `cart.prepare` with `cart_id`
and also validates item mutations. Core must invoke this callback under its
native cart lock; native direct routes still require qualification. Company Admin
must explicitly invalidate a pending/approved Employee candidate before taking
over its checkout, preserving decision audit and invalidation notification. A changed policy,
month or snapshot cannot consume the old approval. Explicit invalidation unlocks
an unreserved candidate; reserved or consumed approvals cannot be invalidated.

`preparePlacement`, `completePlacement`, `compensatePlacement`, `requestApproval`,
`decideApproval`, `invalidateApproval` and `setMonthlyLimit` accept a shared Medusa
context and persist atomically. Generated CRUD is privileged infrastructure.
A Company Admin distinct from the requester decides requests; a different Buyer
with the same Customer cannot approve the request either. Data migration from an
existing upstream Approval table requires explicit Company membership mapping;
the migration refuses to infer this relation or reinterpret upstream zero limits.

## HTTP and notifications

All Store paths below require an authenticated Customer with an active Buyer in
`:company_id`. Identity, role, amount and quota are resolved on the server.

`GET /store/b2b/companies/:company_id/carts/:cart_id/approval` is advisory and
strictly read-only. It returns:

```ts
{
  role: "admin" | "employee", buyer_id: string,
  can_place: boolean, approval_required: boolean,
  currency_code: string, amount: string, period: string,
  limit: string | null, committed: string, reserved: string,
  remaining: string | null,
  request: ApprovalRequest | { id: string; status: string; buyer_id: string } | null,
  blocked_reason?: "another_requester"
}
```

Amounts use exact decimal strings in native currency units; clients must preserve
them without Number conversion. `period` is the current UTC calendar-month start.
`remaining` is the current Employee limit minus committed and held usage, floored
at zero. Admin has `limit: null` and `remaining: null` (unlimited); an active
Employee request still makes Admin `can_place: false` until explicit invalidation.
For Admin, `approval_required` stays false because the block concerns takeover.
An Employee viewing another Buyer's shared cart sees only the three-field request
summary plus `blocked_reason: another_requester`, and only their own quota/usage.
The requester and a Company Admin can read the complete immutable request.
An approved request is selected on the server and is usable only for its exact
current candidate. A positive GET response does not reserve anything.

`ApprovalRequest` contains `id`, `company_id`, `buyer_id`, `customer_id`, `cart_id`,
`currency_code`, `amount`, `snapshot`, `snapshot_hash`, `period`, `policy_version`,
`status`, `type`, `handled_by`, `handled_at`, `invalidated_by`, `invalidated_at`,
`reservation_id` and `consumed_order_id`. Native reads also include creation/update
timestamps. Status values are `pending`, `approved`, `rejected`, `invalidated`;
an approved request with `consumed_order_id` is already consumed.


Store under `/store/b2b/companies/:company_id`:
- `GET/POST /approvals`: scoped list / create request with `{cart_id}`.
- `POST /approvals/:id`: `{status: approved|rejected|invalidated}`.
- `GET/POST /approval-policies`: own policy read; Company Admin configures an
  active member's `{buyer_id,currency_code,limit}`.

Merchant `GET/POST /admin/b2b/companies/:company_id/approval-policies` uses native
merchant authentication/policies and the same exact decimal payload. 

The list response is `{approvals: NativeApprovalRow[]}`. Each native row carries
its immutable `ApprovalRequest` in `data`, with native identity/status/timestamps
on the row itself; a storefront can normalize with `row.data ?? row`. Creation
and decision responses are `{approval: ApprovalRequest}` directly. Lists are
currently bounded to 100 records; production pagination is not yet qualified.
`POST /approvals` accepts only `{cart_id}` as business input. The decision endpoint
accepts `{status: "approved" | "rejected" | "invalidated"}`: only a distinct current
Company Admin may approve/reject; the requester or a Company Admin may invalidate
an unreserved, unconsumed request. Merchant users do not become Company Buyers.

Notifications are written to an outbox in the same transaction as decisions.
Call `dispatchApprovalNotifications(container,resolveRecipients)` from
`@mantajs/approvals/notifications` in an application worker. It submits to native
Medusa Notification with stable recipient idempotency keys, then marks submission.
The application resolves recipients and configures channel/template/provider.
No timer, real SMTP delivery or delivered-human acknowledgement is included.
Upstream subscribers contain only a README, not a proven Approval email pipeline.

## Qualification status

Memory-port tests prove the public domain outcomes, not PostgreSQL locks, native
workflow recovery, new/existing database migration or storefront acceptance.
Native composition must verify all placement and cart-mutation bypass routes,
final total/currency basis, concurrent placements, rollback/replay, notification
submission and archive installation on the exact candidate before activation.
No UI, npm publication, deployment or full recipe qualification is claimed here.


Checkout completion hooks authorize placement. External PSP session initiation
also requires Core's durable pre-payment authorization gateway; a client-secret
flow cannot rely on this advisory GET or a completion-only hook as its financial
reservation. The launch composition targets native System and Bank paths; actual
PSP callbacks, requires_more, cancellation/reconciliation and actor restoration
need their own exact-candidate qualification.
