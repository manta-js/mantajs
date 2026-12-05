# Migrations, recovery and operations

Apply native module migrations after backup. `Migration20261028180000` copies legacy Company settings/proofs/submissions additively, preserving IDs/bytes/hashes/frozen audit and leaving archives. `Migration20261028180002BankTransfer` replays idempotent setup under a distinct global migration name to avoid Consignment's collision; its rollback is no-op. Earlier rollback drops new neutral tables, and old archives do not contain subsequent new activity. A backup of every involved schema, native financial data and private document bytes is required for restoration.

Monitor pending/rejected submissions, unmatched actual receipts, native capture/refund totals and failed digest validation. No bank polling, statement reconciliation or retention job exists. Private documents live in the database and expand backup size. Resource/native cart locks and receipt keys support retries, not arbitrary external banking transactions.

No measured performance or production/SLA claim is made by this reference. Set workload-specific budgets and test fresh install, upgrade, concurrent writes and interrupted requests in the target composition. See [compatibility](compatibility.md).

## Completed-cart recovery

After a receipt, use the authenticated Bank cart GET to recover its existing Order rather than relying on native completion to remain callable after payment-session reconciliation. Native Medusa2.23.0 may refuse the repeated completion with400 once the original Bank session is cancelled. Verify the resolved order, receipt and native capture before deciding to retry any financial action; retain the same receipt idempotency key. See the [HTTP recovery contract](api.md#recover-a-completed-cart-after-a-receipt).
