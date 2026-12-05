> Local unpublished PALAS port candidate: `@b2b/bank-transfer@0.2.1-medusa.2.23.1.0`, native Medusa2.23.1/UI4.3.1. Previous edition receipts below do not qualify this port; a dedicated feature recipe remains required before activation.

# Bank Transfer 0.2.0

> Historical edition: `@b2b/bank-transfer@0.2.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](docs/compatibility.md) and [installation](docs/installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Record offline bank commitments, private payment evidence and merchant-attested receipts without connecting to a bank. This independent plugin needs neither Core nor Company Payment Options. A document, approval, authorization and actual receipt of funds are different facts.

Requires Node `>=22.22.0` and the exact native peers in [compatibility](docs/compatibility.md). This edition declares Medusa 2.23.0; the compatibility matrix records the host integration scenarios and limits. No npm publication is claimed.

## Quickstart in your Medusa application

Obtain the compiled local archive and checksum. Set `PLUGIN_ARCHIVE` to that archive; install Core's local archive together when required (Core 0.3.0 for Company Payment Options and Consignment).

```sh
export PLUGIN_ARCHIVE=/absolute/path/to/plugin.tgz
npm install "$PLUGIN_ARCHIVE"
```

Merge this into `medusa-config.ts` while preserving host database/HTTP configuration and other providers:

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
npx medusa build
npx medusa develop
```

For Consignment, run the required constraint installer after migrations and before first use as described above. Follow [installation](docs/installation.md) for all prerequisites and local peer archives, then run a [synthetic use case](docs/use-cases.md). The host owns PostgreSQL, HTTP secrets, native module configuration and real provider setup.

The complete offline reference starts at [docs/index.md](docs/index.md): API and middleware, data, exports, security, operations and release limits. No private workspace, demo server or source monorepo is required.
