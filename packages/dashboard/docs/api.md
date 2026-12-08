# HTTP and command-line interfaces

The dashboard ships **zero backend HTTP routes or middleware**. It calls the native Medusa Admin API and installed plugin APIs using the native authenticated client. Native backend authentication/authorization and errors remain authoritative. It does not redefine native route inputs, filtering, pagination or idempotence.

| B2B backend dependency | Role | Failure behavior |
| --- | --- | --- |
| `/admin/b2b/settings/commerce` | Read/write persisted `mixed` / `b2b_only` mode through Core | 404 without Core → native menu; 403 read → mixed navigation |
| `/admin/b2b/search` | Search registered B2B entities; all area lists registered names | Server access/data refusal remains visible |
| Registered plugin `/admin/b2b/*` APIs | Company-scoped pages/actions | Governed by those plugins, not granted by the shell |

An Admin page/menu link is not an HTTP API grant. The fork preserves native pages and extension registrations; Core owns company models, rights, filters and effects. There is no customer-facing Store API, server workflow or payment provider in this package.

## CLI reference

| Command | Inputs/defaults | Output/effect |
| --- | --- | --- |
| `b2b-dashboard install [--write] [--ejected dir]` | Consumer cwd; config discovered among TS/JS/MJS/CJS | JSON dependency/edit report; dry-run by default; backup and config write only with flag |
| `b2b-dashboard eject [--out dir]` | Default `./b2b-dashboard` | Copies src, notices/provenance, preset and EJECTED hashes; never overwrites or writes into src/admin |
| `b2b-dashboard inventory [--ejected dir]` | Package or ejected src | JSON imported/expected/installed versions and blocking findings |
| `b2b-dashboard scan [dir|archive.tgz]` | Default package root | JSON path/import/provenance-pattern findings over tree or archive; [detection limits](security.md) |

Commands use cwd and print JSON. Blocking findings/refusals return nonzero (normally 1); unknown command returns 2; missing command prints usage. Unknown flags throw. Repeated write-install refuses an existing backup; ejection refuses an existing destination. No network publication, backend mutation or migration is performed by these commands. See [installation](installation.md), [extensions](extensions.md) and [security](security.md).
