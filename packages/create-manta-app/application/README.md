# Your Manta application

This generated application contains your Manta B2B shop: an optional Manta storefront, merchant Admin and a Medusa backend already configured with Manta Core and Dashboard.

With a storefront installed, read [Your first Manta B2B shop](GETTING_STARTED.md) to create the merchant account, explore the prepared data and try a company purchase. For backend/Admin only, open the private invitation below and manage the prepared catalog and companies from the merchant Admin; connect your own storefront or API client for a buyer journey.

## Start and resume

```sh
npm run setup
npm run dev
```

The creator normally runs these steps for you. Setup uses the private configuration in `apps/backend/.env`, migrates the dedicated database, adds the guarded Manta demonstration seed, prepares the merchant invitation and connects the storefront to its real resource IDs. It refuses production mode. Replaying setup preserves the invitation and existing storefront environment.

- Storefront: <http://localhost:8000>
- Merchant Admin: <http://localhost:9000/app>
- Invitation URL: `apps/backend/.starter/admin-invitation.txt`

Your selected mode is `b2b` (company purchasing only) or `mixed` (B2B + B2C), recorded in `manta.project.json` and backend configuration. Core and Dashboard are included in both modes. The creator asks whether to install the Manta storefront; Carbon remains its design and code provenance. With `--no-storefront`, only `apps/backend` is generated and setup/dev/build operate without a frontend. Profile changes require a deliberately configured installation; no browser switch changes server permissions. This creator does not offer a B2C-only mode.

## Application structure

`apps/backend` provides the API and merchant Admin. `apps/storefront` provides the selected Manta or Forge storefront. Root `scripts` orchestrates setup and local development. The optional `compose.yaml` starts PostgreSQL and Redis for development; the applications themselves run with Node. The Manta creator supplies the exact local candidate packages and matching dependency lock.

Ctrl+C stops the applications. To stop Docker infrastructure and keep its data, run `docker compose stop`. Existing infrastructure and databases must be dedicated to this project before applying a demonstration seed.

The selected composition can include Quotation, Sales Proposals, Company Credit, Bank Transfer, Lists, Account Manager and Documents. Core-only generation omits these extensions. Generic roles and financial approvals are outside this launch composition. Media/payment/email production providers and deployment recipes are separate configuration steps.

## Medusa Cloud preparation

Use Node 24.x. Configure the backend project directory as `apps/backend`; when present, configure the separate storefront project as `apps/storefront`. Cloud builds each package separately, so a root build is only a local convenience. Backend start is `npm run start`; it launches the built `.medusa/server` application. Backend runtime assets must stay under `apps/backend` so Medusa can copy them into the server build. Configure dedicated PostgreSQL/Redis, CORS, secrets, and public URLs using Cloud environment variables; local `.env` and Compose are not deployment configuration. Do not run this demonstration setup in production.

The creator uses exact pinned npm registry packages by default; those versions must be published before installation. Root `vendor/` archives are only used when explicitly selecting `--packages-dir` for a local preview. Their inclusion through Cloud's dependency pruning and backend build has **not** been qualified. Use registry packages for the default deployment composition. No Cloud deployment has been executed or certified here.

This application is generated from backend and orchestration sources in `manta-js/mantajs`, combined with the selected independently versioned `manta-js/starter-manta` or `manta-js/starter-forge` storefront. The creator distributes its pinned source snapshot with its MIT licence and provenance. The CLI bundle records both source revisions; public availability of those exact commits is verified separately.

## Invitation and password-reset emails

On Medusa Cloud, this backend keeps the automatic email provider when no custom email provider is configured. Cloud email is unavailable locally. For recipients outside your Cloud organization, verify a sender domain in Cloud and set `MANTA_EMAIL_FROM` to a permitted sender on that domain.

For self-hosting or local delivery, configure both `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in the private `apps/backend/.env` (or deployment environment). The sender/domain must be authorized in your Resend account. The backend then registers the native `@mantajs/core/notification-resend` provider; no extra SDK package is needed. Supplying only one value refuses startup. Selecting Resend replaces automatic Cloud email for this application.

In **B2B → Invitations**, configure the public storefront acceptance URL and enable invitation email delivery after transport is ready. Merely configuring the provider does not enable these emails. Core renders invitation content; this backend also renders native customer password-reset emails. Other application notifications need their own rendered content. Test with an authorized recipient and verify the link and acceptance flow. A local native notification capture can verify content and links without external delivery; it does not prove that a Cloud or Resend mailbox received the message. Keep provider credentials and invitation links private.

See [Medusa Cloud email prerequisites](https://docs.medusajs.com/cloud/emails) and [Resend account and sender prerequisites](https://docs.medusajs.com/resources/integrations/guides/resend).

## Commerce extensions

Generated launch applications install nine packages: Core, Dashboard, Quotation, Sales Proposals, Company Credit, Bank Transfer, Lists, Account Manager and Documents. Approvals and Purchase Rules remain separate packages and are excluded from launch. `--composition core` installs Core and Dashboard only. Edit the explicit `optionsCore.commerce.mode` (`b2b_only` or `mixed`), plugin declarations and providers in `apps/backend/medusa-config.ts`, and the matching `apps/storefront/next.config.ts` (the `manta` key), then rebuild. Bank/Credit extensions are registered exactly once. Setup and seed preserve configuration.

Configure Bank receiving instructions in native Admin and enable its provider for the target region before offering it. No fictitious instructions or balances are supplied. Keep the generated dedicated BANK_TRANSFER_CONTEXT_SECRET private and separate from JWT. Provider setup and actual loaded capabilities govern availability; historical records remain readable after feature deactivation. Run the normal Medusa db:migrate setup after adding/removing modules on owned disposable data first.

## Native dependency security policies

Use the declared Node 24.14.1 and npm 11.21.3 toolchain when resolving this graph. The generated application root ships these npm overrides for the Medusa 2.23.1 dependency graph:

```json
{
  "overrides": {
    "@medusajs/cloud": { "dompurify": "3.5.0" },
    "@rushstack/node-core-library": { "ajv": "8.20.0" },
    "glob@14.0.2": "14.0.6"
  }
}
```

These policies belong to the application that installs Medusa. npm ignores overrides declared by a leaf plugin. For an existing Medusa 2.23.1 host, merge the same policies into its installation-root package.json, regenerate its lock with strict peer checks, and run production/full audits plus application tests. Preserve any other deliberate host policies. Installing a Manta plugin alone does not apply these host corrections.

DOMPurify 3.4.17 is pinned by Medusa Cloud; its SAFE_FOR_TEMPLATES bypass requires sanitized output to be reparsed. Glob 14.0.2 is pinned by Medusa CLI/framework/admin-bundler; its advisories concern ignore-pattern expansion and brace-containing root/cwd paths. Rushstack pins AJV ~8.13.0; the AJV advisory requires the $data option. These dependency advisories do not by themselves establish that a specific application route exposes the prerequisite. See [DOMPurify](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j), [Glob](https://github.com/advisories/GHSA-qxr8-q827-836c), and [AJV](https://github.com/advisories/GHSA-2g4f-4pwh-qvx6).

The scoped Glob policy leaves older Glob versions used only by the Jest development toolchain unchanged. Check the full audit separately from the production audit; do not infer a clean development graph from a clean production graph.

## Developer documentation: Manta + Medusa

From the project root, run `npm run docs:connect -- --client codex` (or `claude`, `cursor`). Manta + Medusa is the default; `--manta-only` retains the narrower choice. The equivalent creator command is `create-manta-app connect-docs --client codex` inside an existing project. No client is installed automatically and no global client configuration is written.

Codex uses its native TOML editor to write `.codex/config.toml`; an installed Codex CLI is required. Claude Code uses project `.mcp.json` with HTTP transport; Cursor uses `.cursor/mcp.json`. Existing configuration is preserved, entries with the same URL are retained, and occupied names receive a suffix. Project trust, disabled servers, approval choices and tool permissions remain yours. Open the project in your chosen client and review/approve its documentation servers normally. A configured file does not prove a live connection.

Use Medusa for native APIs and extension guides, Manta for Company permissions and its plugins; mixed tasks should consult both. See `AGENTS.md`. Client formats: [Codex](https://developers.openai.com/codex/mcp/), [Claude Code](https://code.claude.com/docs/en/mcp), [Cursor](https://cursor.com/docs/context/mcp).

Codex uses its native TOML editor, which can normalize formatting and comments; configuration values are retained. The project configuration is written with private file permissions.

## Dependency install scripts

The generated root `package.json` declares npm 11.21.3's native `allowScripts` policy for both Core and all-extensions compositions. It approves only the reviewed backend identities `@swc/core@1.16.30`, `msgpackr-extract@3.0.7`, `protobufjs@7.6.6` and `@medusajs/telemetry@2.23.1`. Run `npm ci` from this application root to apply that policy.

Other versions and newly added dependencies require manual script review before adding an exact identity to `allowScripts`. Storefront dependencies remain subject to npm's native default policy unless explicitly reviewed; these four approvals do not qualify every storefront install hook. Keep this policy with the application and review it when updating its dependency lock.

## Professional commerce examples

See [Try professional commerce](DEMO_COMMERCE.md) for the synthetic Company prices, purchase rules, credit, Bank proof/receipt workflow and private document examples included with the full application.
