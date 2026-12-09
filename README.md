# Manta B2B plugins

Open-source TypeScript plugins for Medusa2.23.1. This repository contains the sources of Core, Dashboard, Quotation and Sales Proposals, their tests and public documentation. It contains no example applications, templates or precompiled plugin bundles.

| Package | Published npm version |
| --- | --- |
| @mantajs/core | 1.0.5 |
| @mantajs/dashboard | 1.0.4 |
| @mantajs/quotation | 1.0.0 |
| @mantajs/sales-proposals | 1.0.0 |

Documents is a generic plugin maintained separately: [medusa-plugin-documents](https://github.com/manta-js/medusa-plugin-documents), future npm name @mantajs/documents (not published). It is not a workspace of this B2B repository.

## Install published packages

```sh
npm install --strict-peer-deps @mantajs/core@1.0.5
npm install --strict-peer-deps @mantajs/dashboard@1.0.4 @mantajs/quotation@1.0.0 @mantajs/sales-proposals@1.0.0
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
