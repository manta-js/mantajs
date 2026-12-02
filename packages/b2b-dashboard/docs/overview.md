# Dashboard: scope and responsibilities

> Historical edition: `@mantajs/dashboard@0.2.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](compatibility.md) and [installation](installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Use the MIT community fork of the Medusa 2.22.5 Admin with B2B and B2C navigation. Core supplies company APIs and registered pages. The fork keeps native extension discovery and a shared React Query client. It includes no Enterprise access-control code or admin SSO.

Commerce mode is persisted server-side. `mixed` shows shared catalog then B2C/B2B sections. `b2b_only` shows B2B commerce entries and redirects corresponding B2C pages. A navigation mode is not an authorization boundary. Core plugin registrations supply company/order/buyer/group pages; the dashboard does not create those backend contracts. Without Core commerce settings (404), native navigation remains. A 403 settings read falls back to mixed navigation. Enterprise RBAC servers are refused; server authorization remains mandatory.

See [use cases](use-cases.md) for supported/extension boundaries and [compatibility](compatibility.md) before adoption.
