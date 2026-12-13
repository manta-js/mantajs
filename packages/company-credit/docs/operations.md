# Operations and recovery

Native Settings > Company credit controls new selections through the same
persistent flag exposed by extension.feature. Turning it off preserves account
and movement reads, already selected settlement, removal and full cancellation.
Do not remove the accounting code while selected lines or recoverable checkouts
remain. Raw rollback to a backend without its lifecycle can lose settlement.

Selection and GET estimates do not reserve funds. prepareCheckout reserves
under the account lock; completeCheckout records debit+hold_release with the
Order reference. Compensation reverses that exact receipt. A compensated
checkout can retry with a new generation. Its stable Core key must be reused
for one intent rather than generated from the current time.

Full cancelOrderWorkflow.orderCanceled restores only completed own checkout
debits. It is idempotent and compensable, with another attempt generation for a
retry after cancellation rollback. A cancellation receipt prevents late
checkout compensation from crediting the same debit twice. Partial refunds,
credit limits, overdraft and applying credit after an order is already payable
are not exposed. A proof upload belongs to the payment provider and never
confirms received funds on its own.

Back up accounts, transactions, ledger receipts, checkouts and settings before
upgrade. Run all additive migrations. Down migrations refuse destructive
rollback with financial history; reconcile the state rather than deleting it.
Do not expire or release a prepared hold blindly while native checkout may
resume. Recovery and cart locks must be qualified together on a disposable
backend. Never reset shared or production data to run that qualification.

## Forward repair of a shared migration identity

An early Core migration shared the initial Credit migration identity. The forward repairs preserve the originals and the native journal. A complete validated Credit schema is left unchanged, including balances and ledger history. A wholly absent initial schema is created through the original migration; partial schema or orphaned follow-up tables are refused before mutation.

Back up and rehearse the upgrade in isolation. Reconcile a refusal rather than resetting accounts or changing journal entries. Repair down migrations are no-ops, not a guarantee of safe automated historical rollback.

## Native migration assets

The compiled package includes the native `.snapshot-company-credit.json` beside
its historical migrations. The module key remains `companyCredit`; Medusa uses
the kebab-case name for this snapshot. Building from source copies it explicitly.
After migrating a cold installation, native generation should find no new model
migration; generation is not a replacement for running the historical SQL.

Review every proposed schema change. The historical SQL also enforces
nonnegative balances, positive transaction and checkout amounts, and positive
checkout generations. These four checks are not expressed by the DML snapshot:
a direct database-to-model schema diff can propose dropping them. Do not apply
that diff or a generated CREATE baseline blindly. Preserve these checks, the
migration journal and financial rows when rehearsing an upgrade.
