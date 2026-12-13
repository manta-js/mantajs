# Candidate dependency lock

`manta.json` (with storefront) and `manta-backend.json` (backend/Admin only) are npm v3 locks for the historical local Core1.1.0 / Dashboard1.0.5 composition, shared by B2B and mixed modes. Backend and storefront use `apps/backend` and `apps/storefront`; backend local archives resolve from `../../vendor/`.

The creator copies candidate tarballs to the generated root `vendor/`, selects this lock, adjusts the root package name and uses `npm ci`. Until the candidate versions are published and qualified, the lock does not describe a registry-only installation. No native B2C profile is offered by the Manta creator.

The backend-only lock was pruned by npm install --package-lock-only --offline --ignore-scripts from the existing npm graph. Both modes share each composition lock.

After independent review, both composition graphs were normalized with npm offline and validated by `npm ci --dry-run --offline --ignore-scripts`. Npm normalization removes the unused root picomatch entry, so the optional fdir peer has no incompatible v2 sibling. Already-locked picomatch2 remains nested beneath its v2 consumers; picomatch4 stays under tinyglobby/vite. The backend-only graph excludes all storefront workspace and nested workspace entries.

## Extensions V2 candidate

The creator selects Core1.2.0 and Dashboard1.0.6. Its `all` composition additionally
selects Quotation1.0.1, Sales Proposals1.0.1, Purchase Rules2.0.0, Company Credit0.1.0,
Bank Transfer1.0.2, Lists0.1.0, Approvals0.1.0 and Sales Representative0.1.0.
The two storefront source pins identify their respective candidate commits.

Every composition lock must be resolved by npm against the exact final local
archive bytes and the matching storefront workspace, then qualified with npm ci.
A package version alone does not qualify a rebuilt archive. Do not copy Manta's
lock to Forge or manually invent resolved URLs/integrities for unpublished packages.
Missing or stale locks remain an explicit release gate; `--no-install` generation
can still be used while preparing a candidate.

The private release consumer generates each composition from exact local archives,
runs npm package-lock-only, then validates npm ci on disposable data. Preparation
and a dry run are separate from an actual cold installation and from registry
availability. Native B2C remains a separate qualification profile; the creator
supplies Manta B2B or mixed compositions.
