# Company Credit

This package owns Company/currency balances, native cart credit-line selection,
checkout settlement, full order cancellation, its Admin pages and settings.
Use public `@mantajs/core/extensions`, `@mantajs/core/workflows` and exported
Core helpers. Keep merchant and Buyer authorization at their HTTP boundaries.
Never treat client metadata as Company attribution.

Read [the offline reference](docs/index.md) and README.md before changing the ledger. Preserve account
row locks, atomic journal/receipt/checkpoint writes, generation-bound rollback
and idempotency. Selection is an estimate; reserve only during Core checkout.
Credit is payment, not a merchandise discount. Never convert foreign native
credit lines into company refunds. Disabled selection must preserve accounting
for existing selected lines and historical reads.

Run `npm run test:unit` and `npm run typecheck`; build with `npm run build` in a
qualified Medusa environment. Memory ports test outcomes, not PostgreSQL locks
or native workflow recovery. Financial changes also require disposable runtime
qualification of concurrent checkout, rollback/retry and cancellation; never
reset a shared or production database to run tests. Do not claim partial
refund support: it is not exposed in this version.
