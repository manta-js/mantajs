# Upstream sources and licenses

Manta Dashboard derives its Admin source tree from the MIT-licensed Medusa Dashboard 2.23.1. See [NOTICE](../NOTICE.md) for the scope of the adaptations and the boundary with proprietary backend modules.

- [Medusa MIT license](LICENSE).
- [Medusa Enterprise license notice](ENTERPRISE-LICENSE.md), retained to document the excluded proprietary backend modules.
- [Dashboard source inventory](dashboard.json): official archive, source hashes and Manta changes.
- [Draft Order adapter](draft-order.json): native input, transformations and generated output hash.

The JSON records are machine-readable inputs for the build, source-alignment tests, license checks and source ejection. They are not application settings. The current upstream release is identified in `dashboard.json` and `draft-order.json`.
