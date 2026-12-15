# Release status

1.1.0-alpha.3 is a local unpublished candidate. This guide does not claim that its npm
package, archives, runtime migrations or hosted documentation are released or
qualified. The release owner records exact package versions, archive integrity,
source identities and runtime receipts before publishing.

Implemented candidate surfaces: Company/currency accounts, dated opening/manual
movements, native Admin list/detail/settings, Company-scoped reads, explicit
cart credit selection/removal, checkout reserve/debit/compensation and full
native order cancellation. Partial refunds and credit application to already
placed/payable orders are not exposed.

MIT licence and the OlivierBelaud’s earlier company-credit provenance appear in LICENSE and NOTICE.
Release documentation and changelog must be finalized from the exact published
npm bytes; old immutable documentation archives must retain their identities.
## Candidate migration correction

A forward repair recovers an initial Credit schema skipped by the shared Core migration identity. Valid existing ledgers remain intact; partial states are refused. See [operations](operations.md#forward-repair-of-a-shared-migration-identity). Upgrade qualification remains tied to the exact candidate archive.
