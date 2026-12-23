# Development

The three workspaces on `main` ship together in 1.1.0-beta.1. Use [the beta quickstart](README.md) to create a project.

[Development on dev](https://github.com/manta-js/mantajs/tree/dev/packages) includes experimental packages with their own version constraints. Keep these out of a beta install. The [historical alpha tree](https://github.com/manta-js/mantajs/tree/c7738fa072d18ed36e95f5aa06590174c586d0ef/packages) remains available for reproducing earlier builds.

The [release plan](release/plan.json) records the source tree and archive digest for each workspace. The creator records its original build revision `e8482f11`. The corresponding [public source](https://github.com/manta-js/mantajs/tree/1981b364d4032439cff371161b18f4ff1f3d7529/packages) has the same three workspace trees.

## Check Core and the optional Sales plugin in a local consumer

Use a fresh Medusa 2.25.2 database for each run. Pack the built workspaces with
`npm pack --ignore-scripts` from each package directory. Install the Core
archive in a local backend with `commerce.mode` set to `mixed`. For the second
run also install the matching Sales Proposals archive, registering it after
Core with `merchant` and `quote` enabled. Run migrations and start the backend
on 127.0.0.1:9000. Provide a disposable Store publishable key from that backend
in `MANTA_TEST_PUBLISHABLE_KEY`. From the repository root on Node 24, run the
command matching the current installation.

```sh
MANTA_TEST_COMPOSITION=core node --test packages/core/tests/integration/packed-capabilities.test.mts
MANTA_TEST_COMPOSITION=suite node --test packages/core/tests/integration/packed-capabilities.test.mts
```

The check reads Store capabilities and verifies anonymous Admin requests
receive HTTP 401. It does not create companies or send proposals.
