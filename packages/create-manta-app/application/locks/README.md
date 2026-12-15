# Alpha composition locks

All eleven Manta plugins use `1.1.0-alpha.1`. Core composition selects Core and
Dashboard. All composition adds Quotation, Sales Proposals, Purchase Rules,
Company Credit, Bank Transfer, Lists, Approvals, Sales Representative and Documents.

The eight npm v3 locks cover Manta/Forge, Core/all and storefront/backend only.
Native npm 11.21.3 produced each graph with strict peers and the exact local TARs,
then passed `npm ci --dry-run --offline --ignore-scripts`. No archive SRI was
fabricated or inherited from a different archive. Local planning refuses stale
or missing selected-archive integrity.

These are local archive locks. Registry mode resolves its own graph after exact
package availability checks. Cold application installation, new/upgrade database
migrations and functional acceptance remain separate release evidence.

Static-composition generation requires `manta.compositionSchema: 2` in each newly generated lock. This records the new graph contract, not acceptance by itself. Regenerate all eight locks against the exact archives, verify nine packages for launch and two for Core, and qualify their SRI before adding this marker. Historical locks are intentionally retained and refused until that work is authorized and completed.
