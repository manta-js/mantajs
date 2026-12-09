# Manta

Source packages for Medusa2.23.1. Install the published packages in your Medusa application; this repository does not include a demo backend, storefront or starter.

| Package | npm version |
| --- | --- |
| @mantajs/core | 1.0.5 |
| @mantajs/dashboard | 1.0.4 |
| @mantajs/quotation | 1.0.0 |
| @mantajs/sales-proposals | 1.0.0 |
| Documents (source name @b2b/documents) | Not published |

```sh
npm install --strict-peer-deps @mantajs/core@1.0.5
# Optional packages:
npm install --strict-peer-deps @mantajs/dashboard@1.0.4 @mantajs/quotation@1.0.0 @mantajs/sales-proposals@1.0.0
```

See each package's README and docs for prerequisites, registration, migrations, public APIs and support boundaries. The [documentation](https://mantajs.com/) complements the [Medusa documentation](https://docs.medusajs.com/). Documents is retained as source, without a public npm installation claim. Package versions are independent.

## Build the source

Use Node24.14.1 and npm11.21.3.

```sh
npm ci --strict-peer-deps
npm run build
npm run typecheck
npm run lint
npm test
```

The build compiles the checked-in product sources and includes migration snapshots. Generated Admin sources and their MIT notices are included. Internal source generators, applications and integration environments are maintained separately. Dashboard's package-local build and customer installation tools remain part of the package.

Only main is maintained in this public repository. npm releases are separate, explicit operations; updating main does not publish packages.

## License

MIT. Retain the package LICENSE, NOTICE and upstream provenance files when using native-derived components.
