# Install Bank Transfer in a native consumer

Current archive: `@b2b/bank-transfer@0.2.0`. Follow [the current compatibility matrix](compatibility.md) for the executed archive installation, backend and browser scenarios and their remaining limits. Commands below describe integration in your own host; they are not a substitute for its acceptance tests. The qualification environment uses Node 24.14.1/npm 11.21.3.


Use an existing clean Medusa application with PostgreSQL, host environment configuration and the [declared peers](compatibility.md). Node must satisfy `>=22.22.0`. The commands below run **in that application**, not in a plugin monorepo. Obtain the built `@b2b/bank-transfer@0.2.0` tarball and its checksum from the distributor. `PLUGIN_ARCHIVE` is its absolute path; it must contain compiled `.medusa/server` assets. npm registry publication is not assumed.

## Native host alignment before archive installation

In the existing Medusa application, preserve its database, HTTP and CORS configuration, then align the native peers before installing local archives:

```sh
npm install '@medusajs/framework@2.23.0' '@medusajs/medusa@2.23.0' '@medusajs/admin-sdk@2.23.0' '@medusajs/ui@4.3.0' '@medusajs/icons@2.23.0' 'react@19.3.1' 'react-dom@19.3.1' 'react-router-dom@7.18.5'
```

```sh
export PLUGIN_ARCHIVE=/absolute/path/to/plugin.tgz
npm install "$PLUGIN_ARCHIVE"
```

For Core-dependent compositions use `npm install /absolute/path/to/core.tgz "$PLUGIN_ARCHIVE"`; installing all required local archives together avoids trying to fetch an unpublished internal peer. With optional Bank Transfer, include its archive in that same install. Install the declared native peers at their exact versions rather than using `--force` or `--legacy-peer-deps`. Keep the host's existing `projectConfig`, database URL, HTTP secrets and CORS configuration.

Merge these entries into the exported `defineConfig` object in `medusa-config.ts`; do not discard existing modules/plugins:

```ts
plugins: [{ resolve: "@b2b/bank-transfer", options: {} }],
modules: [{
  resolve: "@medusajs/medusa/payment",
  options: { providers: [{
    resolve: "@b2b/bank-transfer/providers/bank-transfer",
    id: "bank",
    options: { instructions: "Use the order reference", context_secret: process.env.JWT_SECRET },
  }] },
}],
```


Use the same secret as `projectConfig.http.jwtSecret`, at least 32 characters. Enable `pp_bank-transfer_bank` in the intended native Region after migrations. Configure Settings → Virement bancaire before checkout. The native Payment module needs no Company dependency. Keep other registered providers when composing the array. The provider is intentionally offline: native capture/refund calls refuse to claim a bank operation.

Generic settings default to `enabled:true`, `instructions:""`, `proof_required:false`. The personal policy defaults to customer commitment and funds required for preparation. A trusted server wrapper may supply a stricter policy; clients cannot supply signed policy context. No external bank credential is needed.

```sh
npx medusa db:migrate
npx medusa user -e admin@example.test -p 'replace-with-a-local-test-password'
```

Complete package-specific setup above, then build/start from the consumer:

```sh
npx medusa build
npx medusa develop
```

Use the backend URL and Admin URL printed by the host. Sign in with the synthetic merchant and execute [use cases](use-cases.md). A successful install command alone does not prove provider/HTTP/Admin behavior. The2.23.0 target qualification remains in progress; peer pins are2.23.0, not a compatibility override.

## Upgrade and removal

Back up custom and native data together, install the replacement exact archives, compare [data](data.md), migrate and replay synthetic authorized/refused/retry cases before serving traffic. For removal first stop new dependent operations, reconcile outstanding financial/logistics work, preserve history and remove host registration/provider references, then rebuild. Uninstalling an npm dependency is not a schema rollback. [Operations](operations.md) describes destructive downs and backup boundaries.


Install all required unpublished `@b2b` archives together in one archive installation command; add optional archives only for features being configured. Never use `--force` or `--legacy-peer-deps`. Contributor-only resolver/effect/AJV build workarounds are not plugin production dependencies. Keep the application lockfile and verify the archive checksum from the distribution receipt.
