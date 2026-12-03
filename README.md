# Manta

Source code for `@mantajs/core` and `@mantajs/dashboard` 1.0.3, targeting Medusa 2.23.1.

Core adds company purchasing accounts, buyers, shared addresses and company cart/order attribution. Dashboard is an optional community Admin with B2B or mixed navigation and a shared catalogue.

## Install in a Medusa application

```sh
npm install @mantajs/core@1.0.3 @mantajs/dashboard@1.0.3
```

Follow the [Quickstart](https://mantajs.com/docs/quickstart/) for prerequisites, plugin configuration and migrations.

- [Core documentation](https://mantajs.com/docs/core/)
- [Dashboard documentation](https://mantajs.com/docs/dashboard/)

## Work on the source

Use Node 24.14.1 and npm 11.21.3. Both packages live in this repository because the Core Admin build reuses Dashboard source components.

```sh
npm ci --strict-peer-deps
npm run build
npm run typecheck
npm run lint
npm test
```

The `examples/b2b-*` directories illustrate backend extensions. They are application code, not additional published packages.

## License

MIT. Dashboard and native-derived Admin components retain their upstream licences and provenance files in the package directories.

## Release workflow

Fetch and integrate the current `origin/main` before preparing a release. Keep the current package layout and upstream notices, preserve the existing tests, and bump Core and Dashboard together when a change affects both. Build and verify the exact archives before publishing; published npm versions must never be overwritten.
