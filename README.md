# Manta

Published runtime references, targeting Medusa 2.23.1:

| Package | Published version | Source reference |
| --- | --- | --- |
| `@mantajs/core` | 1.0.5 | [Core docs](packages/core/docs/index.md) |
| `@mantajs/dashboard` | 1.0.4 | [Dashboard docs](packages/dashboard/docs/index.md) |
| `@mantajs/quotation` | 1.0.0 | [Quotation docs](packages/quotation/docs/index.md) |
| `@mantajs/sales-proposals` | 1.0.0 | [Sales Proposals docs](packages/sales-proposals/docs/index.md) |

This branch is a **documentation-only source candidate** against those immutable npm runtimes. Runtime code, package versions, peers and lockfiles are unchanged. Each package carries the exact matching website documentation revision2, including its release manifest. Distribution identities use absolute URLs to that immutable web edition, so the existing npm files list needs no additional root file. A future npm publication requires a new package version; this documentation lot publishes no npm archive.

Core adds Company purchasing accounts, Buyers, shared addresses and Company cart/Order attribution while retaining native Medusa commerce. Dashboard is an optional Admin navigation shell. Quotation activates customer RFQs and Sales Proposals activates merchant offers over the shared negotiation engine in Core; each preserves the bound native draft/Order identity.

## Install in a Medusa application

```sh
npm install --strict-peer-deps @mantajs/core@1.0.5
# Optional Admin shell and commercial facades:
npm install --strict-peer-deps @mantajs/dashboard@1.0.4 @mantajs/quotation@1.0.0 @mantajs/sales-proposals@1.0.0
```

Follow [Core installation](packages/core/docs/installation.md) for native prerequisites, registration and migrations, then the selected add-on's installation reference. The [Quickstart](https://mantajs.com/docs/quickstart/) provides the website entry point. Register Core once; optional facades do not install a second negotiation engine.

## Read and use the documentation

Each package supplies `README.md`, `AGENTS.md`, `llms.txt` and `docs/` through its existing npm files list. Start with the [integration map](packages/core/docs/integration-recipes.md), [agent entry](packages/core/docs/agents.md), [exact API](packages/core/docs/api.md) and [public extension contracts](packages/core/docs/extensions.md). The [customer RFQ](packages/core/docs/recipes/customer-rfq.md) and [merchant Sales Proposal](packages/core/docs/recipes/merchant-sales-proposal.md) recipes include the unchanged HTTP script and a redacted receipt for the exact published runtime. Their provider and interruption limits remain explicit.

For the matching website edition, agent entry points are the [navigation skill](https://mantajs.com/SKILL.md), [language indexes](https://mantajs.com/llms.txt), [versioned package contracts](https://mantajs.com/releases/llms.txt), and the [read-only documentation MCP endpoint](https://mantajs.com/mcp). MCP and browser WebMCP retrieve the same public documentation passages; browser navigation belongs to WebMCP. They grant no Company access and perform no Medusa business mutation. Their deployment follows the website delivery, independently of these source documentation changes. Use [official Medusa documentation](https://docs.medusajs.com/) alongside Manta contracts for native commerce behavior.

## Work on the source

Use Node 24.14.1 and npm 11.21.3. Packages share this repository; the Core Admin build reuses Dashboard source components.

```sh
npm ci --strict-peer-deps
npm run build
npm run typecheck
npm run lint
npm test
```

`npm run lint` checks package sources, tests, configuration and scripts, plus root tests/scripts and JavaScript configuration. All receive the same finite language checks: debugger statements, unreachable code, constant non-loop conditions, assignments in conditions and unsafe finally blocks. Core backend sources additionally receive the Medusa architecture rules; Dashboard sources receive React hooks checks. Build output, dependencies, caches and `*.generated.ts` retain the upstream preset exclusions. This lint command does not claim type-aware analysis or a full security audit.

The `examples/b2b-*` directories illustrate backend extensions. They are application code, not additional published packages.

## License

MIT. Dashboard and native-derived Admin components retain their upstream licences and provenance files in the package directories.

## Release workflow

Fetch and integrate the current `origin/main` before preparing a release. Keep the current package layout and upstream notices, preserve the existing tests, and bump Core and Dashboard together when a change affects both. Build and verify the exact archives before publishing; published npm versions must never be overwritten.
