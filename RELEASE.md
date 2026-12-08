# npm releases

Current source candidate: Core 1.0.3 and Dashboard 1.0.3, targeting Medusa 2.23.1. Registry publication and consumer qualification are separate release steps.

Packages are distributed only through npm. The GitHub repository contains their source code.

The template `release/publish.yml` builds, checks and publishes both workspace packages. It is not an active workflow. To activate it, copy it to `.github/workflows/publish.yml` using a GitHub access that permits workflow changes. It uses npm trusted publishing (OIDC), not a stored npm token. Configure the trusted publisher for each package on npm with:

- GitHub organization: `manta-js`
- Repository: `mantajs`
- Workflow filename: `publish.yml`
- Allow direct publishing with `npm publish`.

Configure this trust once the npm package exists, before running the workflow. The account performing the initial release needs npm publishing rights. A workflow file alone does not grant those rights. Use the same version in both package manifests, update the English documentation and qualify the release before dispatching publication. Verify both registry versions and their installation afterwards.

## Customer CSV compatibility change (unpublished source candidate)

Core customer CSV now uses fixed top-level columns with JSON object/array cells and an `additional_fields` JSON object for custom selected fields and hook contributions. This replaces data-dependent flattened columns such as `metadata.some_key` and `addresses.0.city`, whose meanings could change between pages. CSV consumers must update their column mapping and parse these JSON cells. JSON exports retain their record format. See [operations](packages/core/docs/operations.md) and deviation `CUSTOMER-CSV-STABLE-SCHEMA` in [.harness/upstream-deviations.json](.harness/upstream-deviations.json). This source correction does not itself replace any published npm archive.

Admin B2B endpoints require an authenticated, unscoped merchant User. Secret API keys are refused, including on mirrored native routes; integrations must use the documented merchant authentication flow.
