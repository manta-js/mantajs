# Candidate dependency lock

`manta.json` (with storefront) and `manta-backend.json` (backend/Admin only) are npm v3 locks for the exact local Core1.1.0 / Dashboard1.0.5 composition, shared by B2B and mixed modes. Backend and storefront use `apps/backend` and `apps/storefront`; backend local archives resolve from `../../vendor/`.

The creator copies candidate tarballs to the generated root `vendor/`, selects this lock, adjusts the root package name and uses `npm ci`. Until the candidate versions are published and qualified, the lock does not describe a registry-only installation. No native B2C profile is offered by the Manta creator.

The backend-only lock was pruned by npm install --package-lock-only --offline --ignore-scripts from the existing npm graph. Both modes share each composition lock.

After independent review, both composition graphs were normalized with npm offline and validated by `npm ci --dry-run --offline --ignore-scripts`. Npm normalization removes the unused root picomatch entry, so the optional fdir peer has no incompatible v2 sibling. Already-locked picomatch2 remains nested beneath its v2 consumers; picomatch4 stays under tinyglobby/vite. The backend-only graph excludes all storefront workspace and nested workspace entries.
