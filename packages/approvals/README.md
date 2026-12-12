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

Configure `createApprovalsExtension({resolvePlacement,isEnabled?})` from
`@mantajs/approvals/extensions` in Core's extension registry. Its optional
`authorizeEmployeePlacement` callback is a read-only preflight returning explicit
true only for eligible Employee checkout. It cannot grant merchant authority or
bypass Core validators. `prepareCheckout` rechecks under the budget lock and
reserves; Core's existing lifecycle invokes `completeCheckout` or compensation.
There is no second checkout engine. Disabling the extension refuses new Employee
placement; historical receipts still complete/compensate safely.

The required server resolver reads the final native cart total and a complete
snapshot (items, quantities, prices, discounts, taxes, shipping, total, currency,
Company/requester, resource revision and conditions). It must verify cart scope,
including ownership and Company. Amount is a nonnegative decimal **string in
native major currency units**, up to 12 fractional digits; no client total or
arbitrary minor-unit conversion. The extension adds a canonical snapshot hash
and re-resolves Buyer identity. An approval ID may originate from UI selection,
but the service binds it to requester, Company, cart, total, currency, snapshot,
policy version, period and a single execution.

The same resolver must be registered as `approvalPlacementResolver` in the
application container for Store approval request APIs. These APIs verify the
scoped cart before invoking it. Without this resolver, requests fail closed.
The resolver receives nullable fields on request creation and must load native
resources itself, rather than relying on a checkout-only snapshot.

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

Store under `/store/b2b/companies/:company_id`:
- `GET/POST /approvals`: scoped list / create request with `{cart_id}`.
- `POST /approvals/:id`: `{status: approved|rejected|invalidated}`.
- `GET/POST /approval-policies`: own policy read; Company Admin configures an
  active member's `{buyer_id,currency_code,limit}`.

Merchant `GET/POST /admin/b2b/companies/:company_id/approval-policies` uses native
merchant authentication/policies and the same exact decimal payload. Read lists
are currently bounded to 100 records; production pagination is not qualified.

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
