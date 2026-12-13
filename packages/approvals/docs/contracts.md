# Server extension and data boundaries

Approvals is an optional native Medusa plugin. Install it after Core and run native migrations. Plugin discovery loads the `approval` module and workflow registration installs the Core extension; do not register that same extension twice. The native Admin extension does not require the Manta Dashboard fork.

## Exact purchase ledger

Policies, frozen requests, reservations, budgets, audit and notification outbox are persisted in the plugin’s PostgreSQL module. A policy belongs to one Company, Buyer and currency. Budget periods are UTC calendar months. Unique active identities and serialized ledger mutations prevent competing Cart and Draft attempts from separately spending the same allowance. Decimal values retain up to 28 integer and 20 fractional digits. There is no currency conversion or implicit refund reset.

A Draft request stores its real native Order ID with a Draft resource type, accepted proposition/revision/acceptance references and no Cart ID. The additive resource migration preserves legacy Cart snapshot hashes and receipt generations. A prepare receipt belongs to its original budget month. Commit and compensation are generation-bound and idempotent; an unknown or fundable payment outcome retains its reservation.

Back up policies, requests, reservations, budgets and notification history together. Do not repair quota by deleting individual ledger rows. Migration conflicts and unarchived history must be reconciled explicitly; a downgrade is not a way to erase consumption or outbox evidence. Snapshots contain commercial and Buyer information: apply the merchant’s access, backup and retention policies.

## Public backend integration

```ts
import { createApprovalsExtension } from "@mantajs/approvals/extensions"
```

The factory can customize `{resolvePlacement,resolveDraftPlacement,isEnabled}`. The application may instead register `approvalPlacementResolver` for Cart resolution. `resolveDraftPlacement` is a separate trusted resolver for genuine accepted native Drafts; a custom Cart resolver never substitutes a Cart ID for that resource. A custom resolver is trusted server infrastructure: reload the actual native resource, current Customer membership and exact final amount. Never accept Company authority, role, requester or money from a Store body. Generated module CRUD and backend workflows are privileged infrastructure, not public customer endpoints.

Core supplies separate Cart and Draft callbacks. Draft validation, preparation, completion and compensation use `validateDraftPlacement`, `prepareDraftPlacement`, `completeDraftPlacement` and `compensateDraftPlacement`. Core persists their initial receipts before funding; only a genuine receipt can authorize an Employee. Readonly advisory calls never reserve, release, fund or convert anything.

The final native Order commits the initial reservation once. A crash after Draft conversion is finalized through Core’s existing placement action and original receipts, without requesting a new Draft approval. See the [API contract](api.md) and [operations and notification recovery](guide.en.md#notifications-and-operations).

## Security and operations

Native authenticated Customer routes additionally require the current Company scope; IDs alone grant no access. Employees can inspect their own full requests, and Company Admins the Company’s requests. Merchant audit/configuration uses native Company read/update permissions and supplies no merchant decision endpoint. Dedicated APIs validate scope and state; internal workflow HTTP entry points are blocked.

Run native scheduled jobs for durable notification retries, configure the real absolute storefront approval landing URL and a Medusa email provider, and monitor failed notifications and payment reconciliation. The reference provider receives rendered subject, HTML and text. A submitted message is not a delivery guarantee. No external SMTP or PSP provider is bundled or activated by this plugin.
