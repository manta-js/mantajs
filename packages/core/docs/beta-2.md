# Core 1.1.0-beta.2

The private Manta distribution includes Core and Dashboard for Medusa 2.23.1. The first applicant becomes Admin when a new company is created. Invited colleagues join as Members. Both roles can order for the active company. Only its Admins can manage invitations and membership. A shared cart records its creator separately from the buyer who places the order. The order belongs to the company.

Use a fresh application and a dedicated database. Rehearse migrations separately before considering an upgrade. This candidate does not include negotiation, approval limits or deferred payment providers.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.

Company admins can change the company name and billing address in Company details. Members can read them. Both roles can manage delivery addresses separately.

## Installation in a generated project

The 1.1.0-beta.2 creator pins Core and Dashboard together. A new public-registry project uses a root `package-lock.json` and `npm ci`. Its application overrides select `semver@7.8.6` for `@rushstack/node-core-library`. The company access rules and ordering workflow are unchanged.

For an existing [beta 1](beta-1.md) application, keep your project and data. In a separate branch, add `"semver": "7.8.6"` under `overrides["@rushstack/node-core-library"]` in the root `package.json`, keeping the existing `ajv` override. If the project has a v3 lockfile, remove only the stale RushStack semver 7.5.4 entry before asking npm to refresh it. npm 11 can retain that copy even after you add the override.

```sh
node -e "const fs=require('node:fs'),f='package-lock.json',l=JSON.parse(fs.readFileSync(f)),k='node_modules/@rushstack/node-core-library/node_modules/semver';if(l.packages[k]?.version==='7.5.4'){delete l.packages[k];fs.writeFileSync(f,JSON.stringify(l,null,2)+'\n')}"
npm install --package-lock-only
```

Review the lockfile, then run `npm ci` and `npm run build`. This updates the dependency resolution while retaining your current Manta versions.
