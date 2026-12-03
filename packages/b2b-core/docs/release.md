# Manta Core 1.0.2

[Reference](index.md) · [Installation](installation.md) · [Compatibility](compatibility.md)

This edition retires the informative Sales Representative assignment. The Company detail page, assignment API, generated CRUD/model, read-only User links and directory counter are removed. No replacement feature or new merchant authorization rule is introduced.

Company data, Buyer membership, native User/Customer identities and their existing authentication remain. Company purchasing workflows introduced in 1.0.1 continue to own pricing, quantity and shipping orchestration on Medusa 2.23.1.

## Update from 1.0.1

1. Back up the database, configuration and lockfile, then rehearse on an isolated copy. Export the former Company/User assignments if their historical information must be retained. Read [migration limits](operations.md#retirer-les-anciennes-affectations-marchandes-102).
2. Install `@mantajs/core@1.0.2`; align the declared Medusa 2.23.1 peers. Update Dashboard separately if used.
3. Remove application calls to the retired `sales-representatives` endpoints and generated service methods. They are no longer part of Core.
4. Run `npx medusa db:migrate`, `npx medusa build` and the affected Company/Buyer journeys. Migration `Migration20261202230000` drops only `b2b_sales_representative`, without `CASCADE`.

The migration's rollback recreates an empty association table; it cannot recover removed rows. Restore a verified backup when those rows must be recovered. Native User/Customer records, Company business fields, addresses, Buyer memberships and purchase attribution are preserved.

This documentation describes the candidate. The final archive receipt identifies its source, integrity, exact dependency graph and executed integration results. Previous qualification does not replace that receipt.

Core uses [MIT](../LICENSE), retaining embedded Medusa notices in [PROVENANCE](../PROVENANCE/README.md).
