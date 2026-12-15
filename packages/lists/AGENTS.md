# Integrating Manta Lists

Start with [the offline reference](docs/index.md). Use the same [Store/Admin contract](docs/api.md) and [ownership/extension boundaries](docs/contracts.md) as human integrators.

- Medusa2.23.1 and Core 1.1.0-alpha.3; install a validated archive, register plugin plus `lists` module and run native migrations.
- Read public usage capabilities with the native publishable key. Other Store calls require a current Customer and explicit personal/Company context.
- Treat module CRUD and backend workflows as privileged. Authenticate actors and derive trusted sales-channel permissions server-side. Do not replace native pricing, stock or purchase guards.
- Copies are independent; list items contain no frozen price or reserved stock. Distinct Cart gestures remain additive. Use the durable `/cart-intents` boundary and stable UUID for retries; legacy `/cart` has no deduplication.
- Qualify the exact archive, migrations, current owner/refusal paths, native cart state and connected starter composition. Component fixtures and unit passes are separate from release acceptance.
- [Release/operations scope](docs/operations-release.md) states the remaining identity/qualification requirements. This source guide does not announce an npm publication.
