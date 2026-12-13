# Operations, compatibility and release

## Operational checks

Use native Medusa migrations and normal application backup/recovery. Inspect the active configuration and installed archive before changing versions. Verify all three list scopes, current owner access, template publication and the four flags after upgrade. Check that a copied list survives source edits and that native cart errors leave the source list intact.

Deletion is soft deletion. Customer/Company deletion does not automatically erase retained list references. Disabling features is reversible and does not delete records. The migration rollback refuses an existing saved-list record; an empty rollback removes list/item/settings tables. No scheduled purge, reindex or export job is provided.

Responses containing customer/list data are private. The public capability endpoint contains only four flags and is not cacheable. Do not place Customer tokens or shared cart IDs in public links or logs.

## Diagnose failures

| Symptom | Check |
| --- | --- |
| Store capability GET is rejected | Publishable key, exact installed plugin version, native Store routing and registered extension |
| Lists disappear after a setting change | Global flag and relevant usage flag; records are retained |
| Company access is refused | Current Customer, active Buyer membership, current Company and destination cart |
| A template cannot be copied | Published source plus enabled owned-list destination |
| A product cannot be added to cart | Current variant, native availability/pricing/purchase rules and sales channel |
| Admin owner/variant picker is unavailable | Native resource read permissions and request error; do not invent an owner |
| Startup/migration fails | Actual module registration, database connectivity, complete migration logs and installed archive |

## Qualification scope

The package includes source tests for HTTP policy, native workflow discovery, cart-lock authorization refusal, table query state and native Admin permissions. The opt-in PostgreSQL suite uses the compiled module to exercise migrations, independent copies, rollback and preservation after replay. The browser component suite uses real Medusa controls with controlled HTTP fixtures, including French labels and plain owner names.

Those layers do not establish native full-cart pricing/stock/compensation, starter checkout acceptance, cold dependency installation or a published release. Qualify the exact Core/add-on versions, backend, starter build, seed and enabled capabilities. A missing composition remains blocked. No cross-version compatibility, Cloud/provider deployment or high-volume performance budget is asserted by this guide.

## Candidate release

Package source version:0.1.0, MIT. Candidate changes include personal/Company/template Lists, four independent settings, native authenticated APIs, locked personal cart authorization, native merchant management and public usage capabilities. The Admin table uses the shared Core Add filter menu. Clearing personal scope and Customer filters keeps the native table rendered, and the Customer menu choice is unavailable until its personal scope is selected.

No npm or website publication is claimed here. The release identity in `release-manifest.json` remains pending until the runtime, archive, documentation and integrated compositions have passed their required checks. A release must replace pending identity fields with the qualified runtime source and public documentation URL and regenerate file hashes; it must not fabricate a publication or reuse an earlier candidate's receipt.

The common site/documentation branch and public release process are maintained outside this package. The offline documentation remains the source for that edition. Report compatibility issues through the suite's normal repository/support channel, including package/Core/Medusa versions and an expurgated reproduction rather than credentials or customer data.
