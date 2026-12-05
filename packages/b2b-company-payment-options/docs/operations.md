# Migrations, recovery and operations

Migrate in the host after backup of custom schedules/allocations/history plus native orders/payments. Migration history is retained; rollback may remove schedules/history and is not a refund. Restore a consistent database snapshot, then reconcile native provider events rather than deleting debt bookkeeping. The host supplies Payment, Locking, real provider credentials/webhooks and explicit invoice/shipment events.

Monitor schedule debt, overdue installments, creating/pending requests, unmatched native movements and subscriber failures. Overdue is computed on read against real due timestamp and persisted on reconciliation, including partial unpaid balances. No reminder or debit job exists. Retry keys and order/policy locks must be preserved. Native edits adjust unpaid balances backward; increases affect final installment; overpayments require native refund. Use `createOrderPaymentCollectionWorkflow` at exact requested amount, never native full-balance update for an installment.

No measured performance or production/SLA claim is made by this reference. Set workload-specific budgets and test fresh install, upgrade, concurrent writes and interrupted requests in the target composition. See [compatibility](compatibility.md).
