# Manta Dashboard 1.0.1

[Reference](index.md) · [Installation](installation.md) · [Compatibility](compatibility.md)

Companion release for Core **1.0.1**, targeting native Medusa **2.23.1**, UI **4.3.1** and React **19.3.1**. The public config helper and Dashboard API remain unchanged. Core owns Company APIs, workflows, authorization and pages; the Dashboard organizes navigation and remains optional.

Install the exact npm version, wrap the existing `admin` options with `withB2BDashboard`, and rebuild the host. A compiler is only used by the optional configuration-editing CLI, not by the helper integration.

Keep [LICENSE](../LICENSE), [NOTICE](../NOTICE.md) and `PROVENANCE/` when redistributing or ejecting. The vendored source originates from Medusa **2.22.5**; the runtime target does not change this attribution. Enterprise permissions and Admin SSO remain excluded.

The final archive receipt records source, integrity, composition and actual verification results. This page does not announce publication or borrow qualification from earlier versions. Rehearse upgrades with a config backup and preserve ejected changes before replacing dependencies.
