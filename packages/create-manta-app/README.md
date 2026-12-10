# Create Manta App — source candidate

Create a complete Manta B2B commerce application: Core, merchant Dashboard and an optional Manta storefront (Carbon provenance preserved). Choose **B2B only** or **B2B + B2C**. There is no B2C-only creation mode.

This is a source candidate, not published on npm. It is an active, targeted source fork/port of Medusa's `create-medusa-app`2.23.1. `UPSTREAM.json` records its immutable origin, exact raw source hashes and active module mapping. It is not a wrapper around a separately executed `create-medusa-app`. The generated application still uses Medusa's native migrations, workflow execution and user invitation commands. No Mercur code is included.

## Start a project

No global install is needed. With Node 24.x, npm and Git >=2.28:

```sh
npx --yes --package=/absolute/path/create-manta-app-0.3.0-fork.0.tgz create-manta-app
```

The interactive creator asks:

1. Your project name.
2. B2B only, or B2B + B2C.
3. Whether to install the Manta storefront.
4. Merchant account email.
5. PostgreSQL: local, external, or Docker.

Core, Dashboard and the Manta discovery seed are included automatically. Storefront installation defaults to yes; use `--no-storefront` for backend/Admin only. There is one starter and no plugin or starter picker. The local archive includes the exact unpublished Core1.1.0/Dashboard1.0.5 candidates and the small PostgreSQL client dependency. Maintainers first generate the bundled snapshot from the backend sources in this checkout and the pinned standalone storefront, then provide qualified Core/Dashboard archives. The source checkout alone has no generated application snapshot.

### PostgreSQL local

This is the default. Start PostgreSQL on your machine first. The fork uses the upstream maintenance-database discovery and create/check mechanism to create a dedicated project database. It does not install PostgreSQL. Default host is127.0.0.1, port5432 and userpostgres. If credentials are needed, an interactive run asks for them with a hidden password. For noninteractive use, supply `--db-user`, `--db-host`, `--db-port` and `PGPASSWORD` in the environment. The default database name is derived from the project; `--db-name` changes it. An existing database is refused unless you explicitly select external mode.

### PostgreSQL external

Set `DATABASE_URL` in the shell and pass `--database external`. Alternatively, the interactive creator asks for a hidden URL. It checks the connection, applies native migrations and the Manta demo seed to this **dedicated** database. It never creates, drops or resets an external database. A database URL inherited from the shell does not override an explicit local or Docker selection.

### Docker development services

Pass `--database docker`. Docker Engine and Compose must already be installed. The generated Compose project starts dedicated PostgreSQL and Redis services with persistent volumes, loopback ports and health checks. The default host ports are5433 and6379; change them with `--db-port` and `--redis-port`. PostgreSQL has a random password. The Compose project scope is random and persisted in its private root `.env`.

The backend and Carbon still run with Node. This prototype does not claim that the entire application has production Docker images. Ctrl+C stops the development servers; `docker compose stop` stops the data services while preserving their volumes.

Redis is optional for the single-process local/external discovery path. Set `REDIS_URL` or use `--redis-url` for an explicit existing instance. Docker mode uses its own Redis by default and ignores an unrelated inherited `REDIS_URL`. The starter registers the native Medusa Redis providers when configured; it does not implement its own cache or queue.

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
  vendor/          # exact local candidate archives in preview editions
  compose.yaml     # Docker mode only
```

The storefront is `http://localhost:8000`; the merchant Dashboard is `http://localhost:9000/app`. Setup writes the private merchant invitation to `apps/backend/.starter/admin-invitation.txt`. Open it to choose your merchant password. The CLI starts the selected servers, waits for real availability and attempts to open the invitation and storefront; `--no-browser` disables opening tabs. If the OS opener is unavailable, the URLs and private invitation file remain usable.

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

Use `--dry-run` for the plan, or `--help` for all options. `--yes` uses supplied values/defaults without questions. A bare command requires its binary on PATH; when using an archive, use the complete `npx --package=... create-manta-app` invocation. No npm package or GitHub release is published by this work.

Existing project directories and symlinks are refused. A generation failure removes only the newly reserved directory. Later failures preserve the project and any created database for recovery. Enter it, review `apps/backend/.env`, and repeat the failed stage: `npm ci` when a lock is present, `docker compose up -d --wait` in Docker mode, `npm run setup`, then `npm run dev`. For a generated-only local project, first create a dedicated PostgreSQL database and configure its URL. Setup preserves configuration/data and the existing invitation on replay. Production demo setup is refused.

## Maintainer packaging

```sh
# From packages/create-manta-app, with a clean committed source checkout.
# Clone the private storefront separately, then check out its exact pin:
git clone https://github.com/manta-js/starter-manta.git /path/to/starter-manta
git -C /path/to/starter-manta checkout --detach a2910e80e27c0b022436aa954c87c46687675bd9
node scripts/bundle-starter.mjs /path/to/starter-manta /path/to/qualified-package-archives
# Install the creator dependencies with the committed package-local lock first.
npm ci --workspaces=false --ignore-scripts
npm pack --workspaces=false --pack-destination /path/to/output
```

The backend and common setup/dev scripts are maintained in `application/` in this repository. `storefront-source.json` pins the separate storefront repository; there is one repository per storefront and no preset or plugin picker. The bundler exports only committed files from both repositories, refuses dirty sources and an unexpected storefront revision, and generates the complete `templates/application` snapshot locally. No separately maintained full-application mirror repository is needed. The composed storefront workspace metadata is updated against its dependency lock; dependency changes require a newly qualified lock.

Bundle clean, committed sources. The prepack check verifies the exact snapshot and candidate archive hashes. Neutral `gitignore` filenames prevent npm rewriting template ignores; scaffolding restores them. `pg` is bundled so an archive can run without fetching runtime creator dependencies. Installing the generated application still needs its dependency graph.

Manta creator, backend template and orchestration sources belong in `manta-js/mantajs`; frontend source belongs only in the independently clonable `manta-js/starter-manta`. The storefront is private while its publication license remains reserved. The generated snapshot, candidate tarballs and creator dependencies are ignored by Git. `starter-source.json` binds the backend source commit/tree, storefront commit/tree, transformations and all generated file/archive hashes.

This source candidate is not an available public npm command or hosted release. Use the exact local archive path shown above. A future release archive or npm publication requires a separate distribution decision; the current package remains private. The CLI's Medusa MIT notices are preserved separately from the storefront's reserved license.

Maintain the fork by reviewing upstream changes against the recorded commit, preserving the Manta-specific difference set and replaying the two-profile, database, seed, interruption and onboarding recipes. Download time, compilation and infrastructure readiness affect startup; no thirty-second or production qualification is claimed by this prototype.

Generated applications are initialized as clean Git repositories with a first commit. Secrets and runtime output remain ignored. Composition-specific npm locks are selected for the bundled candidate packages and unused lock sources are removed from the generated application. Without local candidate archives, the source-only registry path intentionally defers lock creation to npm install; these preview package versions must become available first.

For Medusa Cloud, see the generated starter README: Node 24.x, backend path `apps/backend`, optional separate storefront `apps/storefront`, package-local builds, and runtime assets inside the backend. Root vendor tarballs remain an unqualified Cloud pruning/distribution constraint. No Cloud deployment has been run.

Git is checked before database creation. If Git initialization or the first commit later fails, the generated project and its private database configuration are preserved; run the recovery Git command shown in the error from that directory, then continue `npm ci` and `npm run setup`. Do not rerun creation against the already-created database.
