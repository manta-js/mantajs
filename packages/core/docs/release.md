# core 1.1.0-beta.4

Release target [`@mantajs/core@1.1.0-beta.4`](https://www.npmjs.com/package/@mantajs/core/v/1.1.0-beta.4). See the [starter changes](beta-4.md).

Target Medusa 2.23.1 with the exact source identity in [release-manifest.json](release-manifest.json). Historical receipt and documentation for 1.0.5 remain in [history](history/release.1.0.5.md) and do not qualify this version. No Cloud deployment, external email delivery, real funds or production readiness is inferred.

See [installation](installation.md), [compatibility](compatibility.md) and [operations](operations.md).
## migration correction

A forward repair resolves the shared Core/Company Credit migration identity through physical-state guards. Original migrations and journal entries remain intact; incomplete states are refused. See [operations](operations.md#forward-repair-of-a-shared-migration-identity). This note does not qualify an upgrade or announce publication.

## changes

Core assigns roles per company membership. The first company applicant becomes Admin. Team invitations grant Member access. Both roles can place orders.
