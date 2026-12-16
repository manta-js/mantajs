# Dashboard 1.1.0-beta.2

The private Manta distribution includes Dashboard and Core for Medusa 2.23.1. Merchants review company applications, manage buyer access and find company orders. The active commerce mode determines whether the personal shopping space is also available. Registered routes and native permissions determine which pages are visible.

Use a fresh application and a dedicated database. Navigation does not grant API permission. This distribution excludes negotiation, approval limits and deferred payment providers.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.

Open a buyer in the Manta Dashboard to see their role alongside each company. The same buyer can be an Admin at one company and a Member at another. Membership status is shown separately.

## Installation in a generated project

The 1.1.0-beta.2 creator pins Core and Dashboard together. A new public-registry project uses a root `package-lock.json` and `npm ci`. Its application overrides select `semver@7.8.6` for `@rushstack/node-core-library`. The company access rules and ordering workflow are unchanged.

For an existing [beta 1](beta-1.md) application, keep your project and data. In a separate branch, add `"semver": "7.8.6"` under `overrides["@rushstack/node-core-library"]` in the root `package.json`, keeping the existing `ajv` override. Run `npm install --package-lock-only`, review the lockfile, then run `npm ci` and `npm run build`. This updates the dependency resolution while retaining your current Manta versions.
