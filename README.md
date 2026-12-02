# Manta B2B for Medusa

Source code for `@mantajs/core` and `@mantajs/dashboard` 1.0.0, targeting Medusa 2.23.1.

Core adds company purchasing accounts, buyers, shared addresses and company cart/order attribution. Dashboard is an optional community Admin with B2B or mixed navigation and a shared catalogue.

## Install in a Medusa application

```sh
npm install --save-exact --strict-peer-deps @mantajs/core@1.0.0 @mantajs/dashboard@1.0.0
```

Follow the [Quickstart](https://mantajs.com/docs/quickstart/) for prerequisites, configuration, both required Medusa patches and migrations. Installing the npm packages alone does not configure the application.

- [Core documentation](https://mantajs.com/docs/core/)
- [Dashboard documentation](https://mantajs.com/docs/dashboard/)
- [Documentation en français](https://mantajs.com/fr/docs/)

## Work on the source

Use Node 24.14.1 and npm 11.21.3. Both packages live in this repository because the Core Admin build reuses Dashboard source components.

```sh
npm ci --strict-peer-deps
npm run build
npm run typecheck
npm test
```

The `examples/b2b-*` directories illustrate backend extensions. They are application code, not additional published packages.

## Licence

MIT. Dashboard and native-derived Admin components retain their upstream licences and provenance files in the package directories.
