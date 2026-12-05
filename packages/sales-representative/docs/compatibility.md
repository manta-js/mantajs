# Compatibility boundaries

This local candidate targets Medusa/framework/Admin SDK 2.23.1, UI 4.3.1, React 19.3.1 and Core 1.1.0-sales.0. Qualification tooling uses Node 24.14.1 and npm 11.21.3 on Linux with PostgreSQL 16 and Redis. The package requires Node >=22.22.0; other supported-version combinations are not implied by that engine constraint.

Core alone, Core with Sales Representative, and then Documents 0.2.1-sales.0 / Proposition Management 0.2.3-sales.0 / Quotation and Sales Proposals 0.1.2-sales.0 form the staged qualification target. Native Medusa Admin and optional Manta Dashboard 1.0.2 are separate UI targets. Consult the receipt for actual successes, archive hashes and unresolved checks; this page does not turn a planned test into a passed one.

No Enterprise RBAC installation, other database, serverless environment, external payment/email provider or arbitrary third-party Company module is claimed qualified. Native payment tests use synthetic/test providers. Commissions, territories, quotas, scheduled reports and hierarchical organizations are outside this release. Additional modules require the scope/attribution integration in [extensions](extensions.md) and their own real composition test.


## Restricted and inactive Admin shell

Restricted profiles use the built-in native shell layouts for the main sidebar (`sidebar`), Settings sidebar (`settings.sidebar`) and topbar (`topbar`). Personal or system custom layout JSON is not applied or exposed to these profiles. Layout customization writes remain unavailable, and the shell's customization-existence check reports none. Unknown layout zones are not opened automatically.

Global Search Index administration is disabled for this profile through the native disabled response; it does not enable unscoped Order/Customer search. Native module discovery and the installed product-announcement read remain real native handlers, including their authentication/policy behavior. Installed RBAC is not concealed or replaced with synthetic permissions. This preserves the native bootstrap contract without claiming a separately qualified Enterprise/RBAC composition.

Inactive User profiles can finish these same shell reads, retrieve only their own scalar identity and read the informative Sales context, then receive 403 for business data and mutations. They cannot use an inactive open profile as an unrestricted account. See [the exact metadata boundaries](security.md#native-admin-bootstrap-metadata). Open active profiles retain their normal native layout behavior.

These are intentional UI compatibility boundaries, not claims that a browser campaign has already passed. Check the receipt for the exact archive and separately executed native Admin/Dashboard journeys, including fresh login, restricted self-portfolio navigation and the inactive-state screen. Changes to the native bootstrap endpoints or layout zones require a reviewed adapter and fresh qualification.
