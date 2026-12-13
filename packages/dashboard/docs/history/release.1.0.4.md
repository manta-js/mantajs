> Historical notes relocated into this candidate’s history. Local links open the current reference for navigation; use the original version’s registry archive for its exact documentation and behavior.

# Manta Dashboard 1.0.4

[Reference](../index.md) · [Installation](../installation.md) · [Compatibility](../compatibility.md)

Companion release for Core **1.0.4**, targeting native Medusa **2.23.1**, UI **4.3.1** and React **19.3.1**. The public config helper and Dashboard API remain unchanged. Core owns Company APIs, workflows, authorization and pages; the Dashboard organizes navigation and remains optional.

This release corrects native route outlet duplication and selector keyboard/focus behavior, preserves host configuration callbacks and permission providers, and keeps Company pages supplied by Core. The duplicate Create Product dialog mounting is corrected in this Dashboard; the default native Admin without Manta Dashboard retains the [documented upstream limitation](../compatibility.md#native-admin-product-creation-limitation). These changes require fresh evidence against the final 1.0.4 archives; historical browser results are not a new release receipt.

For Company returns, **Receive items** remains available after a partial receipt while quantities are pending. Core handles cumulative confirmation. Personal return flows retain native Medusa behavior.

Install the exact npm version, wrap the existing `admin` options with `withB2BDashboard`, and rebuild the host. A compiler is only used by the optional configuration-editing CLI, not by the helper integration.

Keep [LICENSE](../../LICENSE), [NOTICE](../../NOTICE.md) and `upstream/` when redistributing or ejecting. The complete source baseline is the official Medusa **2.23.1** Dashboard. Manta commerce adaptations are explicitly recorded against that baseline, and assets are newly compiled. Native permission/RBAC, SSO and audit Admin integrations and gates are restored under the 2.23.1 MIT scope. Restricted backend modules are not included, enabled or qualified.

The final archive receipt records source, integrity, composition and actual verification results. This page summarizes the published runtime; only explicitly matched evidence is reused from earlier versions. Rehearse upgrades with a config backup and preserve ejected changes before replacing dependencies.
