# Development integration

Use `dev` as the common integration branch for the pending Manta release. It combines Core and Dashboard Admin coherence, recipient-consented Company invitations, Quotation, Sales Proposals, Purchase Rules, Company Credit, and the application creator. `main` remains the published source baseline until the integrated candidate is approved for promotion.

The following packages keep independent repositories. Their `dev` refs identify the matching development snapshots; they are not npm publication or production-deployment claims.

| Repository | Development snapshot |
| --- | --- |
| [Bank Transfer](https://github.com/manta-js/medusa-plugin-bank-transfer) | `224c61fab4cc72febbbd012fb7dd9b2c9d259301` |
| [Manta starter](https://github.com/manta-js/starter-manta) | `d5a35b979220012b10406221bff30386056932ff` |
| [Forge starter](https://github.com/manta-js/starter-forge) | `cd3536cf5c862217fc608525e9e6c4bab4d43667` |
| [Documents](https://github.com/manta-js/medusa-plugin-documents) | `c2c0e2f913af` (includes the fulfillment packing-slip example) |

Private documentation development is tracked separately in the release workspace. Some sibling `dev` refs can exist locally before their repository's source-publication checks complete; verify remote availability before using these snapshots in automation.

Keep further contributions on this integration line or merge them into it. Preserve an in-use worktree until its changes are incorporated. A conflict-free Git merge does not replace the package, application, migration, and publication checks required for the release.
