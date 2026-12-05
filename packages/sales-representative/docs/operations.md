# Operations and history

Removing a direct assignment preserves access inherited through a group and vice versa. A restricted session is checked on every request; refreshing a browser is not the authorization mechanism. A disabled restricted profile remains a refusal state and must never fall back to an unrestricted unprofiled Admin.

Prepared commercial facts preserve the attribution selected before native work. On interruption, resume the owning workflow using its original business idempotency key and finalize the same fact only after the business commit succeeds. A permanently failed preparation remains non-reportable. Do not recompute its historical attribution from the new portfolio on retry. Do not mutate committed attribution to repair a report; an authorized adjustment requires a separate auditable fact.

Native Customer data shared across companies is not globally editable by restricted sales profiles. Documents and asynchronous jobs must preserve the requesting identity and check the current owning Company at execution and authenticated download. Worker credentials do not widen the original scope.

Disabling or uninstalling this server plugin removes its enforcement and is a trusted server operation, never an action available to a restricted user. Before uninstalling, revoke or disable the affected external Admin accounts using the host's supported mechanism. Uninstalling must not be advertised as preserving isolation. Migrations refuse destructive rollback while profiles or commercial history remain.

Do not infer past sales attribution from today's assignments. A deleted native User can retain a minimal historical label and stable identifier in facts; no email is copied into attribution snapshots. Export history under the application's applicable retention policy before an explicitly authorized deletion.

## Restore associations exported before Core 1.0.2

Core 1.0.2 retires and drops the former informative `b2b_sales_representative` table. Export its live `{company_id,user_id}` pairs to a trusted JSON backup **before** applying that Core upgrade. Once the table is dropped, installing this plugin cannot recover those associations. A fresh Core 1.0.2 installation has no legacy assignments to import.

After installing this plugin, a trusted server script can call `container.resolve("sales_representative").importLegacyAssignments(backup, authenticatedOperatorId)`. `backup` is an array of objects containing `company_id` and `user_id`. The method verifies all native Users and Companies before writing, deduplicates pairs, creates missing profiles in open mode, preserves existing profile modes and uses the same assignment/exclusivity checks as normal management. It is transactional: any invalid reference or exclusivity conflict rolls back the import. Replaying a valid backup does not duplicate links. No historical sales fact or creation provenance is inferred from this backup.

Qualification of Core 1.0.2 plus this plugin does not by itself qualify an earlier Core 1.0.1 upgrade. The pre-drop backup and its exact restore require their own migration proof on synthetic data before use on an existing store.
