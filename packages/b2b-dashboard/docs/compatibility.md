# Compatibility — Dashboard 1.0.0 candidate

[Reference](index.md) · [Installation](installation.md) · [Release](release.md)

## Exact target

Medusa **2.23.1** native packages, UI **4.3.1**, React/ReactDOM **19.3.1**, React Router **7.18.5**. The campaign toolchain is Node **24.14.1**, npm **11.21.3** and TypeScript **6.0.3**. Keep the host native dependency set aligned; the installer checks its pinned native versions. Node engines declare a minimum, not proof for every admitted runtime.

Core **1.0.0** is the matching Company-API/page composition for this release candidate. It is installed and registered independently, with its own migrations and required native patches. The Dashboard alone adds no backend module, workflow or provider. Native Draft assets are present in Medusa2.23.1; no restoration patch is required.

## Qualification

1.0.0 is a distribution candidate. The final receipt must identify its archive checksum, source, installed graph, build, license scan, native plugin discovery, navigation modes, direct-route behavior, actual Core pages and desktop/mobile journeys. Historical component or browser results do not establish this candidate’s result. Changing Core, native versions or an ejected tree requires the affected recipes to run again.

Only the compositions recorded against the final archive are qualified. No general promise covers arbitrary third-party plugins, Medusa2.22/2.23.0, future versions, other platforms or live payment providers.

## Community scope and provenance

The fork preserves the MIT community snapshot originating from Medusa2.22.5, with a separately recorded Draft adapter for the native target. Keep [LICENSE](../LICENSE), [NOTICE](../NOTICE.md) and the shipped provenance; a new runtime dependency does not reattribute the snapshot.

Enterprise permission/role/policy screens and hooks, route permission guards and Admin SSO are absent. An RBAC-enabled backend is unsupported by this shell. Backend authorization remains mandatory; use the native licensed Admin for that profile. Core’s compatibility with an Enterprise host is a separate qualification.

See the [historical matrix](compatibility-history.md) for prior editions and their bounded evidence.
