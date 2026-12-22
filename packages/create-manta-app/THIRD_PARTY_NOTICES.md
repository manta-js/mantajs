# Third-party notices

This Manta creator contains an active, adapted source fork of `create-medusa-app`2.25.1 from Medusa. Copyright (c)2021 Medusajs. The applicable MIT license notice and exact inspected sources are retained under `upstream/medusa-v2.25.1`. `UPSTREAM.json` maps active modules to their origins and records the upstream commit and source hashes.

Only the creator mechanisms listed in that manifest are forked. Manta keeps its own template packaging, environment safeguards and onboarding composition. Native runtime commands, migrations and seed workflows remain Medusa primitives. Medusa is the underlying commerce engine; the application and its onboarding are Manta.

The `pg` runtime dependency is MIT; its license is included in the bundled package. Bundled Manta Core, Dashboard and Carbon assets retain their own notices and versioned provenance. No Mercur code is included in this creator.

## PostgreSQL client dependencies

The CLI archive includes the complete MIT notices for two dependencies of the PostgreSQL client in their upstream README files.

- `pg-types` 2.2.0, copyright (c) 2014 Brian M. Carlson. See the “license” section in `node_modules/pg-types/README.md`.
- `pgpass` 1.0.5, copyright (c) 2013–2016 Hannes Hörl. See the “License” section in `node_modules/pgpass/README.md`.
