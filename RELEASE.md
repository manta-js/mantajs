# npm maintenance release — Core 1.0.5 / Dashboard 1.0.4

Reconciles the published Core 1.0.4 negotiation engine with every correction from the public audit merge. Quotation 1.0.0 and Sales Proposals 1.0.0 remain compatible through their existing ^1.0.4 Core dependency. Their packages are not replaced.

Core preserves negotiation routes, native draft actions, revisions, finance guards, cancellations and stored data. It strengthens native leaf authorization (including negotiation adapters), Cart-to-Draft replay provenance and preserves the bounded CSV paging already shipped in Core 1.0.4. Dashboard repairs configuration binding/ejection and reports license scan scope accurately.

When upgrading from Core 1.0.3 or earlier, CSV consumers must parse object/array cells and additional_fields as JSON; secret API keys cannot access global B2B Admin routes. This schema and authentication behavior already shipped in Core 1.0.4. Checkout persistent lock recovery requires durable workflow state and the operations procedure.

The optional local Company Payment Options companion is versioned 0.2.1-medusa.2.23.1.1 and widens its Core peer through 1.0.5. Core pins this compatible revision; it is a local qualification dependency and is not published by this release.

# npm releases

Current source candidate: Core 1.0.5 and Dashboard 1.0.4, targeting Medusa 2.23.1. Registry publication and consumer qualification are separate release steps.

Packages are distributed only through npm. The GitHub repository contains their source code.

The template `release/publish.yml` builds, checks and publishes both workspace packages. It is not an active workflow. To activate it, copy it to `.github/workflows/publish.yml` using a GitHub access that permits workflow changes. It uses npm trusted publishing (OIDC), not a stored npm token. Configure the trusted publisher for each package on npm with:

- GitHub organization: `manta-js`
- Repository: `mantajs`
- Workflow filename: `publish.yml`
- Allow direct publishing with `npm publish`.

Configure this trust once the npm package exists, before running the workflow. The account performing the initial release needs npm publishing rights. A workflow file alone does not grant those rights. Version each changed package independently, update the English documentation and qualify the release before dispatching publication. Verify both registry versions and their installation afterwards.

## Customer CSV compatibility (introduced in Core 1.0.4)

Core customer CSV now uses fixed top-level columns with JSON object/array cells and an `additional_fields` JSON object for custom selected fields and hook contributions. This replaces data-dependent flattened columns such as `metadata.some_key` and `addresses.0.city`, whose meanings could change between pages. CSV consumers must update their column mapping and parse these JSON cells. JSON exports retain their record format. See [operations](packages/core/docs/operations.md) and deviation `CUSTOMER-CSV-STABLE-SCHEMA` in [.harness/upstream-deviations.json](.harness/upstream-deviations.json). This source correction does not itself replace any published npm archive.

Admin B2B endpoints require an authenticated, unscoped merchant User. Secret API keys are refused, including on mirrored native routes; integrations must use the documented merchant authentication flow.
