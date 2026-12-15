# Company Credit

[Coordinated Beta features and migration limits](docs/beta-1.md)

[Guide](docs/index.md) · [Install](docs/installation.md) · [API](docs/api.md) · [Security](docs/security.md) · [Operations](docs/operations.md) · [Compatibility](docs/compatibility.md) · [Release](docs/release.md)

> **Candidate `@mantajs/company-credit` 1.1.0-alpha.3, unpublished.** No public release qualification claimed. MIT licensed as part of the Manta suite; see `NOTICE.md`.

Company credit accounts for Manta Core on Medusa `2.23.1`. A buyer can explicitly settle part or all of a company cart with the company's credit. Credit is a **settlement, not a discount**: it is a native cart credit line (`total = subtotal + tax − discount − credit`), so the merchandise subtotal used by Core minimums is unchanged.

- One account per **Company + currency**; never attached to a Customer. Company and currency are immutable after creation.
- Ledger movements (`credit`, `debit`, `hold`, `hold_release`) are written in one transaction under the account row lock (`FOR UPDATE`), with replay receipts. The database enforces `balance >= 0` and `amount > 0`.
- `balance` is the available amount (active holds already deducted); `reserved` reports held funds.
- Manual movements need `expected_balance` (optimistic concurrency) and an `idempotency_key`.
- Credit is never applied automatically, never to personal carts.

## Registration

Requires `@mantajs/core`, PostgreSQL and Medusa's locking module. Checkout registration is explicit through Core options. The plugin also consumes Medusa's native `cancelOrderWorkflow.orderCanceled` hook to restore its own completed credit payments, with exact compensation.

```ts
// medusa-config.ts
import { companyCreditExtension } from "@mantajs/company-credit/workflows";

plugins: [
  { resolve: "@mantajs/core", options: { extensions: [companyCreditExtension] } },
  { resolve: "@mantajs/company-credit" },
],
// The compiled plugin discovers its companyCredit module automatically.
// An explicit modules entry is also supported through ./modules/company-credit.
```

```sh
npx medusa db:migrate   # accounts, transactions, ledger receipts, setting, checkout
```

## Feature

`companyCreditExtension.feature` is `{ key: "company-credit", label: "Company credit", isEnabled, setEnabled }`, persisted in the module's own `company_credit_setting` table. Store balance reads expose `enabled` and `history_available`; history remains readable when disabled.

When the feature is off:

- new selections are refused;
- history, settlement of existing checkouts (complete / compensate / replay), already-selected lines and removal keep working.

## Checkout lifecycle

The extension implements `validatePurchase`, `prepareCheckout`, `completeCheckout` and `compensateCheckout` from the Core checkout contract. The lifecycle types come from the public `@mantajs/core/extensions` contract.

- **Selection (estimate only).** Creates or replaces this plugin's own native credit line (`reference: "company_credit"`, `reference_id: account_id`). It holds no funds. It is refused while a payment session exists; credit lines from other sources are never touched.
- **validatePurchase.** Read-only and fail-closed: same Company and currency, amount positive, finite and at most the amount due. Metadata is never trusted; without an own line nothing is checked and no receipt is produced; foreign lines are ignored.
- **prepareCheckout.** After Core authorization, validates again, then in one transaction under the account lock creates the hold and a `company_credit_checkout` row keyed by Core's idempotency key. A prepared or completed checkout is replayed; a compensated one gets a new generation and a new hold. Zero coverage means no bank session is required for the covered part.
- **completeCheckout.** Works on the exact generation of the receipt: consumes the hold (`debit` + `hold_release`, balance-neutral). The same order is a no-op; another order is refused.
- **compensateCheckout.** Reverses the consume receipt, then the hold. A stale generation is a no-op. No state permanently blocks a retry.

## HTTP API

Admin routes require a global Medusa `user` through session or bearer authentication. API-key actors and scoped RBAC contexts are refused by Core. Native permissions still apply through `authorizeAdmin` on resource `company_credit_account` (`read`, `create`, `update`).

| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `/admin/company-credits` | `company_id?`, `currency_code?`, `limit≤100`, `offset` | `{ company_credit_accounts, count }` |
| POST | `/admin/company-credits` | `{ company_id, currency_code, opening_balance? ≥ 0, metadata? }` | `201 { company_credit_account }`; Company existence rechecked, canonical currency required, `409` on duplicate |
| GET | `/admin/company-credits/:id` | | `{ company_credit_account }` with `reserved` |
| POST | `/admin/company-credits/:id` | `{ metadata?, expected_balance? }` | `{ company_credit_account }` |
| GET | `/admin/company-credits/:id/transactions` | `limit`, `offset` | `{ company_credit_transactions, count }` |
| POST | `/admin/company-credits/:id/transactions` | `{ type: "credit"｜"debit", amount > 0, expected_balance, idempotency_key, description? }` | `201`, or `200` on replay |

Store routes live under `/store/b2b/*` (customer authentication by Core). Every handler refuses non-customer actors and rechecks the active buyer.

| Method | Path | Effect |
|---|---|---|
| GET | `/store/b2b/companies/:company_id/credit` | Balances per currency |
| GET | `/store/b2b/companies/:company_id/credit/:account_id/transactions` | Paginated movements of an account of this Company: id, type, positive amount, description, reference_id/type and date (internal receipt/hash/admin IDs redacted) |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/credit` | Estimate; nothing is held |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/credit` | Select credit (estimate line, no hold) |
| DELETE | `/store/b2b/companies/:company_id/carts/:cart_id/credit` | Remove this plugin's line |

Admin pages: `/company-credits`, `/company-credits/:id` and Settings > Company credit (`/settings/company-credit`).

To create an account, search for the Company by name, select it from the paginated results, then enter its currency and opening credit. The form resolves the selected Company before allowing creation. The account detail records manual credit or debit movements with a reason and the administrator identity; the ledger remains available when new buyer credit selections are disabled.

`GET /admin/company-credits/settings` returns `{ enabled: boolean }`; `POST` to the same route accepts exactly `{ enabled: boolean }`. Native `store.read` / `store.update` permissions apply. This is the same persistent setting read by the extension metadata, not a second flag.

## Limitations

- Evidence is unit tests only (`npm run test:unit`, node:test + tsx, in-memory adapters). **They are not PostgreSQL evidence**; no database, HTTP or Medusa runtime test has been run.
- The migration's CHECK constraints fail if existing rows already violate them.
- Concurrent preparations reusing one idempotency key with different accounts can deadlock; PostgreSQL aborts one of them.
- The custom RBAC resource `company_credit_account` must be granted to roles at runtime; seeding is not provided or verified.
- Full native order cancellation restores only the debit of a completed Company Credit checkout, once. Cancellation rollback reverses that precise restoration; a later retry receives a new cancellation generation.
- Partial refunds, credit limits and overdraft are not exposed in this version.
