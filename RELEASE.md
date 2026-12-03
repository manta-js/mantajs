# npm releases

Current source candidate: Core 1.0.3 and Dashboard 1.0.3, targeting Medusa 2.23.1. Registry publication and consumer qualification are separate release steps.

Packages are distributed only through npm. The GitHub repository contains their source code.

The template `release/publish.yml` builds, checks and publishes both workspace packages. It is not an active workflow. To activate it, copy it to `.github/workflows/publish.yml` using a GitHub access that permits workflow changes. It uses npm trusted publishing (OIDC), not a stored npm token. Configure the trusted publisher for each package on npm with:

- GitHub organization: `manta-js`
- Repository: `mantajs`
- Workflow filename: `publish.yml`
- Allow direct publishing with `npm publish`.

Configure this trust once the npm package exists, before running the workflow. The account performing the initial release needs npm publishing rights. A workflow file alone does not grant those rights. Use the same version in both package manifests, update the English documentation and qualify the release before dispatching publication. Verify both registry versions and their installation afterwards.
