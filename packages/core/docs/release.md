# core 1.1.0-alpha.3 — launch candidate

This edition is a candidate. Final metadata/archive reseal, matching dependency graph, native/browser acceptance and public registry availability remain pending; this page does not announce a release.

Target Medusa2.23.1 with the exact source identity in [release-manifest.json](release-manifest.json). Historical receipt and documentation for1.0.5 remain in [history](history/release.1.0.5.md) and do not qualify this version. No Cloud deployment, external email delivery, real funds or production readiness is inferred.

See [installation](installation.md), [compatibility](compatibility.md) and [operations](operations.md). Current final receipts must be bound to the exact candidate archive before promotion.
## Candidate migration correction

A forward repair resolves the shared Core/Company Credit migration identity through physical-state guards. Original migrations and journal entries remain intact; incomplete states are refused. See [operations](operations.md#forward-repair-of-a-shared-migration-identity). This note does not qualify an upgrade or announce publication.

## Candidate changes

Core now owns Admin and Employee roles per Buyer–Company membership. Existing memberships and new applicants default to Admin; invitations can explicitly assign Employee, and a role change preserves the last active Admin. Employee preparation access alone does not permit order placement.

Commercial `/accept` is separate from `/confirm` placement of the actual native Draft. Durable attempts preserve the original actor, exact financial snapshot and extension receipts before payment or inventory effects, with replay, verified rollback and already-converted finalization. Optional Approvals supplies the shared Cart/Draft monthly ledger. Optional Sales Representative commits the original responsibility after native placement; exact raw native totals take precedence over numeric projections. See [acceptance](negotiation/acceptance.en.md) and [Company roles](guides/en/company-roles.md).
