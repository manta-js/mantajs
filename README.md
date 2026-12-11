# Manta, B2B commerce on Medusa

Manta is a B2B commerce suite built on Medusa: a commerce backend, merchant Admin and customer storefront. Use B2B mode for a private company portal or mixed mode for personal and company shopping.

Start with [the solution](docs/en/index.md), [try Manta](docs/en/quickstart.md), then [understand the purchasing journey](docs/en/manta/concepts.md). [Lire en français](docs/fr/index.md). For application composition and advanced integration, follow [the development guide](docs/en/manta/development.md).

The application creator, Core 1.1.0 and Dashboard 1.0.5 are candidates, not npm releases. Trial instructions use an installation prepared by the maintainer. The CLI assembles a versioned client monorepo with backend/Admin and an optional storefront, offering B2B and mixed modes. The candidate CLI supports Manta and Forge storefronts, optional extensions and a Core-only composition. Each storefront starter has its own canonical repository, starting with `manta-js/starter-manta`; access follows its actual visibility and licence.

This repository contains TypeScript sources for Core, Dashboard, Quotation, Sales Proposals, Purchase Rules and Company Credit and their public documentation. See [current source documentation](https://github.com/manta-js/mantajs/tree/main/docs). Published packages remain available at the following versions:

| Package | Published npm version |
| --- | --- |
| @mantajs/core | 1.0.5 |
| @mantajs/dashboard | 1.0.4 |
| @mantajs/quotation | 1.0.0 |
| @mantajs/sales-proposals | 1.0.0 |

Documents is a generic plugin maintained separately: [medusa-plugin-documents](https://github.com/manta-js/medusa-plugin-documents), future npm name @mantajs/documents (not published). It is not a workspace of this B2B repository.

## Optional launch candidates

These additions are under qualification and have not yet been published as the versions below. Each plugin owns its Admin pages and settings. Omitting it leaves Core and the storefronts usable without that feature.

| Candidate | Capability |
| --- | --- |
| Quotation 1.0.1 | Buyer quote requests, merchant negotiation and native Draft Order conversion |
| Sales Proposals 1.0.1 | Merchant offers and buyer acceptance into the same native Order |
| Purchase Rules 1.0.0 | Product minimum quantities, B2B minimum order amounts and audited cart exceptions |
| Company Credit 0.1.0 | Company/currency balances, explicit checkout selection and company ledger |
| Bank Transfer 1.0.0 | Generic Medusa payment provider, private proof and merchant funds confirmation |

Bank Transfer is developed in its [independent repository](https://github.com/manta-js/medusa-plugin-bank-transfer); it does not depend on Manta Core. A transfer proof does not capture payment. Company Credit supports complete order cancellation; partial refunds are outside this first version. Purchase Rules does not yet enforce carton multiples.

## Install published packages

```sh
npm install --strict-peer-deps @mantajs/core@1.0.5
npm install --strict-peer-deps @mantajs/dashboard@1.0.4
```

Quotation and Sales Proposals are optional extensions. Add only the extension your project needs, after checking its compatibility guide.

```sh
# Optional buyer quote requests
npm install --strict-peer-deps @mantajs/quotation@1.0.0
# Optional merchant offers
npm install --strict-peer-deps @mantajs/sales-proposals@1.0.0
```

See each package's README/docs for prerequisites, registration, migrations, public APIs and support boundaries. The [documentation sources](docs/README.md) include all current public FR/EN guides and agent guidance; package-specific contracts live alongside each package. The website is [mantajs.com](https://mantajs.com/).

## Build from a clean source checkout

Use Node24.14.1 and npm11.21.3.

```sh
npm ci --strict-peer-deps
# npm ci runs the root prepare build. If install scripts were disabled:
npm run build
npm run typecheck
npm run lint
npm test
```

Dashboard's TypeScript bootstrap emits its configuration and CLI JavaScript and adapts the hash-pinned official Medusa Draft Order dependency. Core and the two facades regenerate their Admin screens from public TypeScript sources and guarded adapters. No private atelier or previously built file is needed. Generated JavaScript, declarations, snapshots and temporary compiler output are ignored by Git; npm archives include the executable outputs built for release. Installing the published npm packages does not require the user to build them.

The repository's .mts files are TypeScript ES modules, not JavaScript renamed without types. The migrated tools, tests, configuration and generation code have strict TypeScript checks. Existing upstream declaration files remain authored source contracts.

## Publication

Only main is maintained publicly. The packages are public/open-source; publication authorization comes from the owner's npm credentials, never from this repository. No token, npm publication command or automatic publishing workflow is distributed here. This source update does not republish npm packages or deploy the website. Synchronized versioning and main-triggered npm/documentation delivery are a separate upcoming pipeline change.

## License

MIT. Retain the package LICENSE, NOTICE and upstream provenance files when using native-derived components.
