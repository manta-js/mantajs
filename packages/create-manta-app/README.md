# Create Manta App — source candidate

Create a complete Manta B2B commerce application: Core, merchant Dashboard, nine optional commerce plugins and a Manta or Forge storefront. Choose **B2B only** or **B2B + B2C**. There is no B2C-only creation mode.

This is the 1.1.0-beta.1 release candidate; npm availability must be confirmed before using the public command. It is an active, targeted source fork/port of Medusa's `create-medusa-app`2.23.1. `UPSTREAM.json` records its immutable origin, exact raw source hashes and active module mapping. It is not a wrapper around a separately executed `create-medusa-app`. The generated application still uses Medusa's native migrations, workflow execution and user invitation commands. No Mercur code is included.

## Start a project

Use Node 24.x, npm and Git >=2.28. Company cart actions require Redis-backed native workflows and locks. Docker mode supplies dedicated PostgreSQL and Redis; for local/external PostgreSQL, also configure a dedicated Redis with `--redis-url` or `REDIS_URL` before following the cart journey. Starting without Redis is limited to discovery and cannot qualify the first Company cart action. No global install is needed:

```sh
npx --yes --package=/absolute/path/create-manta-app-1.1.0-beta.1.tgz create-manta-app
```

The interactive creator asks:

1. Your project name.
2. B2B only, or B2B + B2C.
3. No storefront, Manta (fashion), or Forge (industrial).
4. Merchant account email.
5. PostgreSQL: local, external, or Docker.

Use the arrow keys to select one option and Enter to confirm. The full suite is selected automatically; individual composition flags are for advanced use.

Core, Dashboard and Quotation, Sales Proposals, Purchase Rules, Company Credit, Bank Transfer, Lists, Approvals, Account Manager (`@mantajs/sales-representative`) and Documents are assembled automatically. Use `--composition core` to install Core/Dashboard alone. Choose `--starter manta` (default), `--starter forge`, or `--no-storefront` for backend/Admin only. Commerce modes remain `b2b` or `mixed`, without new business presets. Package versions are candidate references; availability is checked before any project/database write. Missing unpublished npm packages fail explicitly: use exact qualified archives with `--packages-dir`. No release availability is implied by these sources.

The generated backend registers extensions only when their explicit `MANTA_*` flags are true. Purchase Rules, Lists, Approvals and Account Manager bootstrap themselves; Credit and Bank objects are passed to Core extensions. Modules come from native compiled plugin discovery; Bank's explicit module/provider configuration merges by native module key. Plugin defaults have no receiving instructions; the explicitly enabled disposable demo seed can add clearly fictitious instructions and the demo region provider. Merchant installations must configure real instructions/provider/region deliberately. A separate random `BANK_TRANSFER_CONTEXT_SECRET` is generated; JWT is never reused. In the disposable all-composition demo only, the seed adds a 75 EUR merchandise minimum, quantity multiple 3 on the selected demo product and synthetic 50 EUR Company credit when the matching plugins are available. These are fixtures, not production balances or merchant defaults. Disabling a loaded feature preserves its readable history; removing its registration removes dependent UI.

Store capabilities are read from current module registration and persisted feature state, not npm presence. Registered-module resolution or settings failures propagate. Bank reports its native registered/enabled/configured/available flags; the region-specific native payment-provider endpoint remains authoritative for checkout.

### PostgreSQL local

This is the default. Start PostgreSQL on your machine first. The fork uses the upstream maintenance-database discovery and create/check mechanism to create a dedicated project database. It does not install PostgreSQL. Default host is127.0.0.1, port5432 and userpostgres. If credentials are needed, an interactive run asks for them with a hidden password. For noninteractive use, supply `--db-user`, `--db-host`, `--db-port` and `PGPASSWORD` in the environment. The default database name is derived from the project; `--db-name` changes it. An existing database is refused unless you explicitly select external mode.

### PostgreSQL external

Set `DATABASE_URL` in the shell and pass `--database external`. Alternatively, the interactive creator asks for a hidden URL. It checks the connection, applies native migrations and the Manta demo seed to this **dedicated** database. It never creates, drops or resets an external database. A database URL inherited from the shell does not override an explicit local or Docker selection.

### Docker development services

Pass `--database docker`. Docker Engine and Compose must already be installed. The generated Compose project starts dedicated PostgreSQL and Redis services with persistent volumes, loopback ports and health checks. The default host ports are5433 and6379; change them with `--db-port` and `--redis-port`. PostgreSQL has a random password. The Compose project scope is random and persisted in its private root `.env`.

The backend and storefront still run with Node. This prototype does not claim that the entire application has production Docker images. Ctrl+C stops the development servers; `docker compose stop` stops the data services while preserving their volumes.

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

## Maintainer packaging

```sh
# From packages/create-manta-app, with a clean committed source checkout.
# Clone the selected storefront separately, then check out its exact pin:
git clone https://github.com/manta-js/starter-manta.git /path/to/starter-manta
git -C /path/to/starter-manta checkout --detach <exact-commit-from-storefront-source.json>
node scripts/bundle-starter.mjs /path/to/starter-manta /path/to/qualified-package-archives manta
node scripts/bundle-starter.mjs /path/to/starter-forge /path/to/qualified-package-archives forge
# Install the creator dependencies with the committed package-local lock first.
npm ci --workspaces=false --ignore-scripts
npm pack --workspaces=false --pack-destination /path/to/output
```

The backend and common setup/dev scripts are maintained in `application/` in this repository. `storefront-source.json` pins the separate storefront repository; there is one repository per storefront and no preset or plugin picker. The bundler exports only committed files from both repositories, refuses dirty sources and an unexpected storefront revision, and generates the complete `templates/application` snapshot locally. No separately maintained full-application mirror repository is needed. The composed storefront workspace metadata is updated against its dependency lock; dependency changes require a newly qualified lock.

Bundle clean, committed sources. The prepack check verifies the exact snapshot and candidate archive hashes. Neutral `gitignore` filenames prevent npm rewriting template ignores; scaffolding restores them. `pg` is bundled so an archive can run without fetching runtime creator dependencies. Installing the generated application still needs its dependency graph.

Manta creator, backend template and orchestration sources belong in `manta-js/mantajs`; frontend sources remain in the independently clonable `manta-js/starter-manta` and `manta-js/starter-forge` repositories. Each keeps its own license and pinned reference. The generated snapshot, candidate tarballs and creator dependencies are ignored by Git. `starter-source.json` / `starter-forge-source.json` bind the backend source commit/tree, storefront commit/tree, transformations and all generated file/archive hashes.

This source candidate is not an available public npm command or hosted release. Use the exact local archive path shown above. The release owner must qualify the exact archives, bundled sources and public registry availability before publication. This candidate is prepared for public distribution; preparation alone is not a publication receipt. The creator preserves Medusa's MIT notices and the MIT licences and provenance included with the Manta and Forge storefront snapshots.

Maintain the fork by reviewing upstream changes against the recorded commit, preserving the Manta-specific difference set and replaying the two-profile, database, seed, interruption and onboarding recipes. Download time, compilation and infrastructure readiness affect startup; no thirty-second or production qualification is claimed by this prototype.

Generated applications are initialized as clean Git repositories with a first commit. Secrets and runtime output remain ignored. By default, the creator uses exact pinned npm registry versions, even when its own archive includes preview packages. Registry generation removes root vendor archives and defers lock creation to npm install; installation first checks every selected version on npm before creating the project or database. `--no-install` and `--dry-run` perform no registry requests. Explicit `--packages-dir /path/to/archives` selects local preview archives and their matching composition-specific locks; unused lock sources are removed.

For Medusa Cloud, see the generated starter README: Node 24.x, backend path `apps/backend`, optional separate storefront `apps/storefront`, package-local builds, and runtime assets inside the backend. The default registry composition does not use root vendor tarballs. Explicit `--packages-dir` previews retain root vendor tarballs, whose Cloud pruning/distribution remains unqualified. No Cloud deployment has been run.

Git is checked before database creation. If Git initialization or the first commit later fails, the generated project and its private database configuration are preserved; run the recovery Git command shown in the error from that directory, then continue `npm ci` and `npm run setup`. Do not rerun creation against the already-created database.

## Candidate packaging

`storefront-source.json` and `storefront-forge-source.json` pin separate public baselines. Release maintainers must update them to the exact qualified/published frontend commits before packing. For isolated local qualification only, `MANTA_BUNDLE_COMMIT=<full40characterSHA>` explicitly overrides the selected pin; generated provenance records this local override and is not a publication receipt. The bundler exports tracked content only and rejects dirty sources, maintained frontend mirrors, tampering and missing exact archives. Prepack verifies both starter snapshots. No new frontend source is maintained under the application template.

`--template-dir` is a supplied clean composed template and may contain either selected starter. `--no-storefront` needs only a backend template. Generated app metadata records the selected starter and composition. Locks are selected by starter and composition: `<starter>.json`, `<starter>-backend.json`, `<starter>-all.json`, `<starter>-all-backend.json`. All eight starter/composition/storefront combinations have native npm locks bound to the exact candidate archives. Native strict offline resolution and npm ci --dry-run have passed; cold application installation, migration and functional acceptance are separate release steps.

Bank capability `enabled` preserves the native plugin setting; `extensionEnabled` reports the effective host feature gate, and `canInitiate` requires the host gate plus native availability. A true enabled setting with configured:false never makes the method payable.

### Exact launch candidate preparation

The Alpha source snapshots are Manta
`cace015357feab3585a418cb8372296d586c21ef` and Forge
`9a5018b8c3ee6b98542ef4839870283b418a0604`. Source qualification does not itself
prove public Git or npm availability. Core, Dashboard and all nine optional
plugins, including Bank Transfer and Documents, use `1.1.0-beta.1`.
Core-only installs Core/Dashboard and omits the nine optional packages.

The eight locks were produced by native npm 11.21.3 with strict peers against
all eleven exact local plugin archives. No registry URLs or archive integrities
were invented. Archive integrity is checked before planning a local project.
Cold installation, migrations, public registry readback and exhaustive functional
acceptance retain their own evidence and status.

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

## V2 candidate composition

The 0.4 creator selects Core 1.2 (Company Admin/Employee roles), Purchase Rules 2.0 (per-variant quantity multiples), and the initial Lists, Approvals and Sales Representative plugins. The Purchase Rules major migration changes aggregated product minimums into independent variant multiples; review its migration guide before an existing-shop upgrade.

When a storefront is selected, setup writes `MANTA_APPROVALS_STOREFRONT_URL` as that storefront’s absolute `/business-approvals` landing page. Integrators can configure a different authenticated landing route; no Admin URL or incoming Host header supplies authority. Invitation acceptance has its own existing configured storefront URL. SMTP/provider configuration remains explicit.

These version references and assembled source changes are candidates. Final archive installation, migration, native payment/Approval lifecycle and both connected storefront receipts are required before promotion. Source preparation alone does not qualify every scenario.

Generated roots include npm 11.21.3's native `allowScripts` policy for the reviewed backend install hooks: `@swc/core@1.16.30`, `msgpackr-extract@3.0.7`, `protobufjs@7.6.6`, and `@medusajs/telemetry@2.23.1`. Both Core and all-extensions compositions receive these exact approvals. New dependencies or versions require manual review; storefront hooks otherwise retain npm's native default policy. See the generated README for installation guidance.
