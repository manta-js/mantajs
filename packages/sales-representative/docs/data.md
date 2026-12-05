# Data and invariants

The plugin owns six soft-deletable models:

| Model                  | Purpose and key                                                                                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sales_profile          | One unique native Admin User ID; open/restricted mode and active flag                                                                                             |
| sales_assignment       | Unique User/Company pair, indexed on both IDs                                                                                                                     |
| sales_group_assignment | Unique User/Company Group pair, indexed on both IDs                                                                                                               |
| sales_setting          | Singleton `default`, multiple/single assignment mode and optimistic version                                                                                       |
| sales_fact             | Unique business dedupe key; prepared/committed state, Company, resource, time, exact decimal amount/currency, representative labels and optional responsible User |
| sales_audit            | Operator, action, resource and safe payload for management/import/preparation changes                                                                             |

IDs refer to native Users and Core Companies/Groups; business service writes validate these owners. Group members remain in Core's membership relation. Resolving a portfolio queries the union of live direct and group origins; it never creates direct assignments for group members. The same Company appears once, with its origins preserved.

All relevant assignment and group-membership writes share the transaction lock described in [API](api.md). In single mode, overlapping groups count as assignments and a conflict rolls back the mutation. Multiple links for the same representative remain valid.

Facts contain minimal name/ID snapshots and no copied email. A deleted native User can remain identifiable in committed history. The application owns retention and backups. Never delete attribution to change current access. Back up these six tables together with Core Companies, groups/memberships, purchase contexts and native owners; restore a consistent database snapshot, not membership copies. See [operations](operations.md) before upgrading from legacy Core.

Committed facts have a partial resource index on subject type/ID and occurrence/ID order for batched list enrichment. Migration `Migration20261203011500SalesFactResourceIndex` adds it without rewriting facts; its rollback removes only that index.
