# Suite releases from qualified archives

Inspect `plan.json` and the repository variable `SUITE_NPM_RELEASE_ENABLED` before selecting a candidate. A previous plan can still reference an earlier release. A Git
push does **not** configure npm permissions, trusted publishers or this variable.
No current package/version is republished to test the workflow.

Native npm 11.21.3 and npm 12.2.3 reported 22 high and 6 moderate advisories
in their native bundles; these remain unresolved globally. The original Node
24.14.1 / npm 11.21.3 pins remain unchanged. Activation requires either a
qualified upstream toolchain or an independent, narrowly scoped applicability
and technical-disposition review bound to the final exact owned TARs, current
supplier advisories, raw TAR guard and sterile native publisher profile. These
source files do not assert that review or activate publication. No manual npm
bundle patch, global waiver or audit-threshold reduction is applied. These
findings are separate from exact distributed Manta runtime/application-peer/
bundled audits, whose existing zero-high/zero-critical gate remains mandatory.

## Release selection

Set the top-level field `"composition": "core"` in **both** the plan and the
qualification attestation for a Core release. Each document lists exactly
`@mantajs/core`, `@mantajs/dashboard` and `create-manta-app`, with `external: []`.
The CLI embeds exactly the two qualified library archives under
`package/vendor/mantajs-{core,dashboard}-<version>.tgz`. This profile requires exactly those three workspaces in its source revision. The catalogue still records the historical package names.
It does not activate the workflow or alter the required qualification profile.

For Sales Desk, set `"composition": "sales-desk"` on the plan and the qualification. The four workspaces are Core, Dashboard, `@mantajs/sales-proposals` and `create-manta-app`. Keep `external` empty. Bind all three library archives to the new version before building both storefront bundles. Pass `sales-desk` after the starter name when running `scripts/bundle-starter.mjs`. Verify the four Core locks and the four Sales Desk locks. The CLI installs Core and Dashboard by default and adds the third library only with `--composition sales-desk`.

The historical full catalogue requires its own matching workspace root and omits the composition field from both documents. No subset is inferred from filenames, package counts or version tags.
Approval, source, tag, documentation and integrity checks apply to every profile.

## Operator contract

1. Qualify the exact TARs in Factory, including a fresh consumer, runtime,
   separately supplied application peers, bundled dependencies, examples,
   licences/privacy and dependency audits. Prepare the real documentation branch,
   its changes, FR/EN coverage and owner **before** the release-triggering commit.
2. Produce an expurgated qualification attestation using the example's schema.
   It identifies the frozen private qualification by SHA256, date and reviewer;
   it contains no private paths, evidence, account IDs, tokens or local URLs.
   This is an operator trust model: CI verifies the committed hashes/contracts;
   it does not pretend to have rerun or independently signed the Factory gates.
3. An authorised operator stages these exact archives and that attestation as
   assets of a draft GitHub release. The draft's target is the qualified source
   commit. `suite-release.yml` never builds, repacks, uploads input TARs or copies
   private evidence. Asset upload and review are a separate authorised operation.
4. Replace the disabled plan with a reviewed plan. Pin the draft release ID/tag,
   asset IDs, file names, byte counts, SHA256, SHA512 SRI and per-package Git tree.
   Source commits may differ only when Git proves identical complete package
   subtrees at both the qualified commit and the workflow HEAD. The npm root stays private.
   The full catalogue also requires qualified Bank and Documents archives from
   their respective repositories and publishers.
5. Configure npm trusted publishing **for each selected workspace package**:
   GitHub owner `manta-js`, repository `mantajs`, workflow `suite-release.yml`,
   environment `npm-release`. The publisher must permit publication of that name.
   Configure that GitHub environment and review its access. Only then deliberately
   set `SUITE_NPM_RELEASE_ENABLED=true`. No static npm token is accepted. Bank's
   separate publisher is not configured by this workflow.

The public examples are deliberately disabled/unqualified placeholders, not an
attestation for today's published versions. Fill/review every value; do not flip
one boolean and reuse the placeholder claims.

## Execution and safe resumption

A main push changing `release/plan.json`, or a dispatch on main, validates the
plan. An absent/disabled plan is a successful no-op. Prepare pins the native npm toolchain (including its shipped semver7.8.6); no project dependency installation occurs. Prepare uses read-only GitHub
API calls, downloads bounded qualified assets, inspects native TARs, and compares
the selected CLI vendor TARs against their exact qualified archives. For the full
catalogue, compare the nine launch CLI vendor TARs against their exact qualified archives from the full eleven-library catalogue. Approvals and Purchase Rules remain mandatory catalogue artifacts but are omitted from the launch vendor set.
The closed workspace set is Core, Dashboard, Quotation, Sales Proposals, Purchase
Rules, Company Credit, Lists, Approvals, Sales Representative and create-manta-app.
For that full catalogue every member is mandatory in both documents. Bank and Documents remain external.
It checks the declared documentation timestamp and equality with the operator attestation, all required qualification fields and dependency
audits younger than 24h. No project dependency installation or product lifecycle runs. Internal dependency and peer ranges are checked using that exact native npm semver tooling. The hashed TAR buffer is interpreted via stdin; only regular files/directories are admitted, without filesystem extraction.

Publish independently repeats prepare with the exact same plan digest. It checks
the selected external archives first (none for Core), then Core before dependent workspaces,
CLI last. Existing npm version + identical SRI, SHA256, bytes and dist-tag is a
verified skip; any mismatch stops. It never retags an existing version or overwrites versions. New publication advances its requested tag only after an exact native SemVer guard refuses equal/newer current tags before the intention and immediately before native publish. This is not a registry CAS: a separate manual publisher can race; release ownership must remain exclusive.

Native toolchain, static-auth and OIDC/runner preconditions are checked before any
intention is written. Known workspace/Bank/Documents repository metadata in the exact TAR
must match its publisher before provenance publication.

Before each new native `npm publish <exact.tgz> --ignore-scripts --provenance`,
the workflow appends an immutable intention asset and downloads it again. Its
name is **package/version**, independent of the plan hash. All repository releases/drafts are searched exhaustively with a bounded, fail-closed paginator, so changing the input draft cannot escape a previous intention. Concurrency serialises normal workflow runs;
a conflicting asset creation stops before npm. No intent/result asset is deleted
or overwritten. Readback confirmations are separate append-only assets.

The actual seven-package publication campaign on 12 December 2026 observed accepted
versions remaining invisible for approximately 14–17 minutes during npm scanning.
Readback therefore allows 240 polls at 5 second intervals (a 20 minute polling allowance
per package). The current ten-workspace sequential publish job is bounded to
240 minutes: ten 20-minute polling allowances, ten native calls bounded to two
minutes each, and 20 minutes for prepare, readbacks and transport. Disabled plans
remain no-ops; this budget does not activate publication. This is not a promised npm visibility time.

A previous intention with an invisible version, a 202/security-processing delay,
DNS failure or interrupted invocation stays pending/uncertain. A rerun may confirm
public identical bytes but cannot invoke publish a second time. A named release owner must
reconcile an actually rejected or uncertain version separately, recording the
registry observations and either a freshly qualified new version or an explicitly
authorised manual continuation of the same version. Never delete the old draft or
its intention to bypass the barrier; the workflow has
no automatic reset, retry-publish, force or version-renaming escape hatch.

GitHub API asset redirects are limited to its two official asset CDN hosts, HTTPS,
with no forwarded GitHub credentials. Registry redirects are refused. Native npm
uses version 11.21.3 with a fresh cwd, HOME, temporary directory, cache and empty
user/global configuration on a GitHub-hosted runner with
OIDC; no source `prepare`/`prepublish` scripts are run. No project installation is
needed. Dependency-audit expiry is checked again between packages.

A final registry readback is **not delivery**. Repeat the announced public
consumer profile and interfaces/examples on exact registry TARs, then finalise,
qualify and deploy the documentation and verify public HTML/Markdown/MCP/legacy
accesses. This workflow leaves that task open; it does not invent a public consumer
receipt or promote a documentation deployment.

## Local verification

Run in the project's Factory runner with Node24 and the pinned npm11.21.3 /
semver7.8.6 provider:

```sh
node --test release/tests/*.test.mjs
node --check release/prepare-suite.mjs
node --check release/publish-suite.mjs
```

Contract-only tests may read exact npm metadata and its complete bundled semver
from an explicitly read-only partial provider; they do not execute or qualify a
complete npm executable. Any executable/toolchain qualification requires the full
native npm installation.

Tests use labelled simulated API/registry responses and native generated fixture
TARs. They test failure/replay boundaries; they are not proof of OIDC settings,
GitHub-hosted execution, registry acceptance or live publication. A real hosted
trial requires the external settings and a genuinely new qualified version.

References: [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/),
[npm publish](https://docs.npmjs.com/cli/v11/commands/npm-publish/).

## Standalone Bank and Documents artifacts

`standalone.mjs` supports only `@mantajs/bank-transfer` from
`manta-js/medusa-plugin-bank-transfer` and `@mantajs/documents` from
`manta-js/medusa-plugin-documents`. Install this helper, its two unchanged suite
helpers and `tests/standalone.test.mjs` in the external repository. Review and
install `standalone-workflow.example.yml` as `.github/workflows/release.yml`.
The template does not run inside this repository. Leave `standalone-plan.json`
disabled until the external qualified draft assets, documentation preparation,
exact product tree and fresh audit are sealed. Its schema has one `package`
instead of a suite's `packages` and no workspace or external references.
Standalone release tags start with `standalone-`.

The standalone plan binds the qualified source commit's entire Git tree and
requires unchanged product files at main. Only `release/` and `.github/` may change for publication. Qualified archives are downloaded
and checked, never rebuilt or repacked by Actions. Configure each package's
trusted publisher against its own repository, `release.yml` and
`npm-release`, then deliberately set `STANDALONE_NPM_RELEASE_ENABLED=true`.
No activation or trust configuration is performed by these tools. A package
must already exist before npm trusted publishing can be configured; authorised
first-publication bootstrap and its durable intent/readback are a separate
operator procedure.

The standalone publisher reuses native npm, the static-auth prohibition,
append-only repository-wide intent discovery, tag advancement guard and exact
registry readbacks. Suite publication still requires both external archives to
be publicly confirmed. The raw TAR guard runs before native TAR interpretation
and npm: only ordinary type 0 files/type 5 directories, bounded decompression
and members, canonical sizes, checksums and zero end blocks are admitted. Links,
PAX and other metadata are rejected. This restriction is an input control; it
does not mark npm's dependency advisories globally unaffected or waive audits.

## Bounded Alpha qualification

The `alpha-artifact-pipeline-v1` profile in `alpha-pipeline-profile.json` is a
The `alpha-artifact-pipeline-v1` profile defines a separate candidate channel.
per-package/archive/audit guards. Old broad attestations cannot qualify Alpha.
A private receipt must bind the clean exact candidate and evidence to this
specific policy, with all five audit axes justified and independently reviewed.
`status: qualified` in a public Alpha attestation means this bounded artifact
pipeline only. Exhaustive functional review follows Alpha deployment; Beta and
official documentation remain subject to the user's separate GO. Native dry-run
proves neither publish permission nor OIDC; actual publication, registry readback
and Alpha deployment remain pending until observed. The examples retain pending
checks and the installed plan remains disabled.

The native publisher child receives only PATH, fixed locale/CI settings and the
explicit GitHub provenance/OIDC variables used by the pinned npm implementation.
It inherits no npm configuration/auth fallback, proxy, NODE_OPTIONS or NODE_PATH.
The private normal-input profile uses the same environment constructor; offline,
network denial, built-in V8 counters and a memory limit are profiling additions.
Real hosted OIDC/publication rights remain a separate required observation.

## Beta 5 candidate and registry checks

Starting with 1.1.0-beta.5, the candidate audit requires three library
archives and eight lock graphs. Use each combination of `manta` or `forge`,
`core` or `sales-desk`, and `backend` or `frontend`, joined with hyphens.
Frontend graphs include the backend. Core graphs must exclude Sales Desk.
The validator compares every owned package integrity with the archive set.

After publication, the public consumer workflow expands both compositions
on each of the four Node, starter and mode combinations. Run
`CLI_VERSION=1.1.0-beta.5 node scripts/qa-cli-consumer.mjs --matrix` to
inspect the jobs without accessing npm. Earlier releases keep the four
Core checks. A successful dependency audit does not replace these fresh installs.

## Medusa baseline

Run `node release/check-medusa.mjs` before starting work on the suite. This checks npm's stable Medusa release, the dashboard and draft sources, manifests, and all eight generated dependency graphs. When upgrading, run with `--before-locks` during the library build. Regenerate the locks and run the complete check before qualification. The publication workflow repeats the live check before preparation and publication.
