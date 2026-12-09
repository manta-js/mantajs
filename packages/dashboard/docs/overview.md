# Dashboard: scope and responsibilities

Use the MIT community fork of the Medusa 2.23.1 Admin with B2B and B2C navigation. Core supplies company APIs and registered pages. The fork keeps native extension discovery and a shared React Query client. It retains native permission, SSO and audit integrations and their module/feature guards. Restricted backend modules are not included or qualified.

Commerce mode is persisted server-side. `mixed` shows shared catalog then B2C/B2B sections. `b2b_only` shows B2B commerce entries and redirects corresponding B2C pages. Core also enforces `b2b_only` on the Store API: public catalog and personal checkout are closed while identity and company admission remain available. Company purchases still require current Buyer membership. Navigation itself grants no permission. Core plugin registrations supply company/order/buyer/group pages; the dashboard does not create those backend contracts. Without Core commerce settings (404), native navigation remains. A 403 settings read falls back to mixed navigation. Native RBAC checks remain effective when the licensed backend module is installed; server authorization remains mandatory. An Enterprise deployment is a separate qualification.

See [use cases](use-cases.md) for supported/extension boundaries and [compatibility](compatibility.md) before adoption.
