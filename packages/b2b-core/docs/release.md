# Manta Core 1.0.1

[Reference](index.md) · [Installation](installation.md) · [Compatibility](compatibility.md)

Correction for Medusa **2.23.1** with the same public business APIs. Company pricing and shipping orchestration belongs to Core workflows; the Company return-receipt action handler belongs to the plugin route. Native Medusa modules continue to perform pricing, inventory, tax, payment and order operations.

The installation path is the npm package, normal Medusa plugin registration, migrations and build. The optional Dashboard has its own config helper. Embedded UI sources retain their original Medusa 2.22.5 attribution in [PROVENANCE](../PROVENANCE/README.md).

This documentation describes the candidate. The final archive receipt identifies its source, integrity, exact dependency graph and executed integration results. Historical 1.0.0 qualification belongs to its original environment and does not qualify 1.0.1.

## Update from 1.0.0

1. Back up the database, configuration and lockfile, then rehearse on an isolated copy. Read [migration limits](operations.md).
2. Install `@mantajs/core@1.0.1`; align the declared Medusa 2.23.1 peers. Update Dashboard separately if used.
3. Remove the old Core-provided native corrections and their lifecycle action after checking whether another application dependency relies on them. Restore the official native package bytes through the application's normal clean install process. Retain any unrelated application actions.
4. Run `npx medusa db:migrate`, `npx medusa build` and the affected business journeys. Check personal versus Company prices, quantity changes, shipping, returns and revocation.

No new public API or schema change is introduced by this correction. A partial historical Cart→Draft operation still requires operational reconciliation; an old journal is not automatically repaired. Removal does not reverse a native order, payment or stock operation.

Core uses [MIT](../LICENSE), retaining embedded Medusa notices. Report reproducible defects with versions, a synthetic scenario, expected/observed behavior and redacted logs.
