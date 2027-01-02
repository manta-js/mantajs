# Create Manta App

[Guide](https://mantajs.com/docs/start/) · [Français](https://mantajs.com/fr/docs/start/) · [Changelog](https://mantajs.com/docs/changelog/#beta-8)

Create a Manta B2B commerce application with Core, the merchant Dashboard and an optional Manta or Forge storefront. Choose **B2B only** or **B2B + B2C**.

The [CLI](https://www.npmjs.com/package/create-manta-app) builds on Medusa’s `create-medusa-app` 2.25.9. It uses Medusa migrations, user invitations and an initial product catalog. See [UPSTREAM.json](UPSTREAM.json) for the original sources and pinned revision.

## Start a project

Use Node 24.x, npm and Git >=2.28. Company cart actions require Redis-backed native workflows and locks. Docker mode supplies dedicated PostgreSQL and Redis; for local/external PostgreSQL, also configure a dedicated Redis with `--redis-url` or `REDIS_URL` before following the cart journey. Starting without Redis is limited to discovery and cannot qualify the first Company cart action. No global install is needed:

```sh
npx create-manta-app@1.1.0-beta.9.1
```

For local builds only, supply `--packages-dir /absolute/path/to/archives` with matching Core and Dashboard archives. Include the Sales Proposal archive when using `--composition sales-proposals`.

### Reinstall or update an existing project

For an application generated since beta 2, run `npm ci` from its root with Node.js 24 and npm 11.21.3. Keep the generated lockfile in Git. For a beta 1 application, keep the project and database. Add `"semver": "7.8.6"` alongside the existing `ajv` entry in the root `package.json` under `overrides["@rushstack/node-core-library"]`. If the project has a v3 lockfile, remove only the stale RushStack semver 7.5.4 entry before asking npm to refresh it. npm 11 can retain that copy even after you add the override.

```sh
node -e "const fs=require('node:fs'),f='package-lock.json',l=JSON.parse(fs.readFileSync(f)),k='node_modules/@rushstack/node-core-library/node_modules/semver';if(l.packages[k]?.version==='7.5.4'){delete l.packages[k];fs.writeFileSync(f,JSON.stringify(l,null,2)+'\n')}"
npm install --package-lock-only
```

Review the diff, then run `npm ci`, `npm explain semver@7.8.6` and `npm run build`. Confirm that Rush Stack uses the pinned version and commit both files. This change keeps the installed Manta version.

### Interactive choices

The interactive creator asks:

1. Your project name.
2. B2B only, or B2B + B2C.
3. No storefront, Manta (fashion), or Forge (industrial).
4. B2B plugins. **Sales Proposal** and **Approvals** are checked by default. Keep Sales Proposal to send proposals, handle quote requests and help buyers with their carts. Press Space to toggle it, then Enter to continue.
   Keep **Approvals** to let company admins manage purchase limits and complete orders on behalf of members.
5. Medusa plugins. Keep **Stripe (test mode)** selected to add card payments alongside the built-in test provider.
6. Merchant account email.
7. PostgreSQL: local, external, or Docker.

Use the arrow keys to select one option and Enter to confirm. Core and Dashboard are selected automatically.

For unattended setup, `--yes` includes Core, Dashboard, Sales Proposal, Approvals and Stripe test support. Use `--composition core --no-stripe` for the base project. Use `--composition sales-proposals` to install Sales Proposal for merchant-prepared orders, quote requests and cart assistance. The generated backend loads `@mantajs/sales-proposals` and the storefront enables `sales-proposals`. The creator rejects `--composition all` before setup. Choose `--starter manta` (default), `--starter forge` or `--no-storefront` for backend and Dashboard only.

The creator writes the commerce mode in `apps/backend/medusa-config.ts` and the matching `manta` key in `apps/storefront/next.config.ts` when a storefront is selected. Keep both modes aligned and rebuild after editing. The setup workflow preserves these files. The demo uses company price lists and a test payment method that does not charge a card.

New storefronts use their explicit build configuration. Historical capability endpoints remain available for compatibility; they do not select the new storefront composition. Native payment-provider endpoints remain authoritative for region-specific checkout availability.

### Purchase approvals and Stripe

Choose `--composition approvals` for purchase approvals alone, or `--composition sales-proposals,approvals` for both. In local archive mode include the matching Approvals archive. The creator registers the approval module and Core checkout extension together. Test [two carts with one budget](https://mantajs.com/docs/plugins/approvals/#shared-budget) as a member. Company admins can always place their own orders.

Stripe test support is preselected. Without credentials, checkout uses PP System. To activate Stripe after setup, configure the backend keys, add the public key to the storefront environment, restart both services and enable Stripe in the region settings. Medusa includes the provider. The generated backend configures manual capture and adds Stripe to the demo region alongside PP System. Supply the following environment variables before creating a project, or use `--skip-db` and fill them in under `apps/backend/.env` before running `npm run setup`.

- `STRIPE_API_KEY` is the server-side test key.
- `STRIPE_WEBHOOK_SECRET` is the signing secret for the endpoint `/hooks/payment/stripe_stripe`.
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is the matching public test key. Only the storefront needs it. Setup copies this public key into the new storefront environment file.

Never pass credentials on the command line. Configure webhook delivery for your backend before testing asynchronous payments. On self-hosted deployments supply the secret and webhook signing key to the backend and the publishable key when building the storefront. Existing regions require payment provider assignment in Medusa.

If you use [Medusa Payments on Cloud](https://docs.medusajs.com/cloud/payments/accounts/stripe), uncheck the additional provider (`--no-stripe`) to avoid configuring a second integration. Account linking happens in Cloud. This creator only sets up the direct Stripe test provider. Cloud-managed checkout requires its own compatible storefront integration.

### PostgreSQL local

This is the default. Start PostgreSQL on your machine first. The fork uses the upstream maintenance-database discovery and create/check mechanism to create a dedicated project database. It does not install PostgreSQL. Default host is127.0.0.1, port5432 and userpostgres. If credentials are needed, an interactive run asks for them with a hidden password. For noninteractive use, supply `--db-user`, `--db-host`, `--db-port` and `PGPASSWORD` in the environment. The default database name is derived from the project; `--db-name` changes it. An existing database is refused unless you explicitly select external mode.

### PostgreSQL external

Set `DATABASE_URL` in the shell and pass `--database external`. Alternatively, the interactive creator asks for a hidden URL. It checks the connection, applies native migrations and the Manta demo seed to this **dedicated** database. It never creates, drops or resets an external database. A database URL inherited from the shell does not override an explicit local or Docker selection.

### Docker development services

Pass `--database docker`. Docker Engine and Compose must already be installed. The generated Compose project starts dedicated PostgreSQL and Redis services with persistent volumes, loopback ports and health checks. The default host ports are5433 and6379; change them with `--db-port` and `--redis-port`. PostgreSQL has a random password. The Compose project scope is random and persisted in its private root `.env`.

The backend and storefront still run with Node. Docker supplies the local database and Redis services. Ctrl+C stops the development servers; `docker compose stop` stops the data services while preserving their volumes.

Without Redis the local/external application is limited to discovery: durable Company cart operations fail closed until native Redis workflow and locking providers are configured. Set `REDIS_URL` or use `--redis-url` for an explicit existing instance. Docker mode uses its own Redis by default and ignores an unrelated inherited `REDIS_URL`. The starter registers the native Medusa Redis providers when configured; it does not implement its own cache or queue.

## Generated application

```text
my-manta/
  package.json
  package-lock.json
  manta.project.json
  apps/
    backend/       # Medusa + Manta Core and Dashboard, seed and private env
    storefront/    # optional Manta storefront, configured from actual seeded region/channel/key
  scripts/         # setup and common dev supervision
  vendor/          # only with explicit --packages-dir preview archives
  compose.yaml     # Docker mode only
```

The storefront is `http://localhost:8000`; the merchant Dashboard is `http://localhost:9000/app`. Setup records current merchant access in private `apps/backend/.starter/admin-access.json`: `kind: invite` contains the native invitation to choose your password; `kind: login` points an existing native account to login. The private invitation file remains available when an invitation applies. The CLI starts the selected servers, waits for real availability and attempts to open the current merchant access URL and storefront; `--no-browser` disables opening tabs. If the OS opener is unavailable, the URLs and private invitation file remain usable.

The Manta seed prepares its branded catalog, native commerce context and company demo accounts appropriate to the profile. It is guarded and replayable. Follow the generated README's first B2B journey to explore the same data in your boutique and Dashboard. Real PSP/SMTP providers and production onboarding are separate configuration work.

## Flags and recovery

```sh
# Generate only: no installation, DB connection, process or network.
create-manta-app my-store --mode b2b --no-install --yes
# Install dependencies; configure and initialize the database later.
create-manta-app my-store --mode mixed --skip-db --yes
# Complete initialization without starting dev servers.
create-manta-app my-store --mode b2b --database docker --no-start --yes
```

Use `--dry-run` for the plan, or `--help` for all options. `--yes` uses supplied values/defaults without questions. A bare command requires its binary on PATH; when using an archive, use the complete `npx --package=... create-manta-app` invocation. Publication and public availability are verified separately by the release owner.

Existing project directories and symlinks are refused. A generation failure removes only the newly reserved directory. Later failures preserve the project and any created database for recovery. Enter it, review `apps/backend/.env`, and repeat the failed stage: `npm ci` when a lock is present, `docker compose up -d --wait` in Docker mode, `npm run setup`, then `npm run dev`. For a generated-only local project, first create a dedicated PostgreSQL database and configure its URL. Setup preserves configuration/data and the existing invitation on replay. Production demo setup is refused.

## Invitation email delivery

The backend keeps the automatic [Medusa Cloud email provider](https://docs.medusajs.com/cloud/emails) when no email override is configured. Core supplies rendered invitation subject/HTML while keeping native template/data. Cloud email is unavailable locally; external Cloud recipients require a verified sender domain (otherwise recipients are limited to organization members).

For self-hosting or local delivery, set both `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in the private backend environment. The backend then registers the optional native `@mantajs/core/notification-resend` provider. A partial pair fails configuration. No additional npm package is required by this fetch-based provider; a Resend account/API key and authorized sender/domain are required, as in the [official guide](https://docs.medusajs.com/resources/integrations/guides/resend). Never commit credentials or select an unapproved test recipient.

Configure the invitation acceptance URL and enable admission email delivery after transport is ready. A local native notification capture may verify the exact rendered invitation and link without external sending; it does not prove external mailbox delivery. Cloud documentation compatibility does not constitute a Cloud deployment receipt.

For Cloud external recipients, verify the sender domain and set `MANTA_EMAIL_FROM` to a permitted address on that domain (for example your application's sender address). Core passes it as native notification `from`; this variable never selects Resend. Without it, Cloud uses its default organization sender, with the organization-member recipient restriction. When using Resend, `RESEND_FROM_EMAIL` configures that provider's sender instead. No external address or sender is seeded by the generator.

Selecting Resend replaces Cloud automatic email for this application. Every other email notification sent through this provider must also supply `content.subject` and `content.html`; template/data-only notifications require their own renderer before dispatch.

## Connect developer documentation

Inside a generated project, run `npm run docs:connect -- --client codex` (or `claude`, `cursor`). The creator also supports `create-manta-app connect-docs --client codex` in an existing project. Both documentation MCPs, Manta and Medusa, are selected by default; `--manta-only` is optional. No client is installed and no global configuration is changed. Existing project/global entries are checked by URL; existing names and settings are retained. The client still controls project trust, server activation and tool approval. Generation with `--no-install` and planning with `--dry-run` do not invoke the configurator or access the network.

Codex configuration uses the installed native client, not a custom TOML parser. Claude Code and Cursor receive their respective project JSON formats. Verify both servers in the actual client before claiming a live connection or a task using both corpora. See the generated `AGENTS.md` for native Medusa versus Manta source selection and fallback documentation access.

Codex uses its native TOML editor, which can normalize formatting and comments; configuration values are retained. The project configuration is written with private file permissions.

The configurator refuses the home directory, CODEX_HOME, and project targets that resolve to global client configuration, including directory aliases. Claude resolution follows local scope over project scope over user scope; a shadowed name gets a distinct project name. Claude/Cursor approval and enablement are managed by the client, not inferred from JSON configuration. Existing approval lists remain unchanged.

Native Codex parsing/editing uses temporary directories with permissions0700 and config copies0600; normal success and error paths remove them in finally. Forced process termination can interrupt that cleanup, so temporary copies may remain accessible to the same user until cleaned. No claim is made that every interruption cleans temporary files.
