# Trust and visibility

Native authenticated Admin Users own portfolios. Existing native/application policies still apply; the plugin introduces no roles. The portfolio is a Company data scope, never a permission grant. Open profiles retain normal application access and can turn off the personal filter. Restricted profiles are confined server-side to their current B2B portfolio and cannot access B2C or manage profiles, assignments, settings, users or security configuration. Inactive profiles remain blocked from business data and writes; the narrow shell/identity reads described below do not turn them into unprofiled Admins.

Client `portfolio` or representative filters cannot broaden a restricted scope. Counts, search, selections, nested native order/customer projections, mutations and authenticated CSV exports use the current Company scope. Shared Customers do not grant access to Orders from their other Companies. Native global endpoints not explicitly supported for restricted profiles are refused. Catalog reference reads expose an allowlisted projection rather than arbitrary negotiated price-list relations.

An API key created by a User who later becomes restricted/inactive is denied rather than used as a bypass. Ordinary service keys keep their native host contract; do not expose them to external sales users. Trusted server code, database owners and generated model CRUD are privileged and can bypass business validation; do not expose them as unrestricted HTTP workflows.

Documents store the actual original requester, including actor type. Execution, heartbeat, publication, retry and authenticated download check current visibility. A worker identity does not replace that requester. Historical labels do not confer access. Removing server enforcement is a trusted deployment operation: first revoke affected external accounts as explained in [operations](operations.md).


## Native Admin bootstrap metadata

For restricted or inactive authenticated User profiles, the following exact `GET`/`HEAD` reads let the native Admin finish loading without granting access to global business data:

- `/admin/modules` reaches the real native module-discovery handler. Its module keys, including an installed RBAC module, are not fabricated or hidden. Native authentication and permission handling remain in effect.
- `/admin/cloud/announcements` reaches the installed native product-announcement handler and its native policy. Other Cloud configuration/preferences and writes remain refused.
- `/admin/layouts/sidebar/configuration`, `/admin/layouts/settings.sidebar/configuration` and `/admin/layouts/topbar/configuration`, without query parameters, return the native empty-default shape: `personal_configuration:null`, `default_configuration:null`, `active_scope:"default"`. Stored personal/system custom configuration, arbitrary widget names and application metadata are not queried or exposed.
- `/admin/layouts/configurations?limit=1&fields=id` returns an empty customization-existence projection (`count:0`, `offset:0`, `limit:1`). This is not access to the global layout directory; expanded fields, another user's filters and unknown layout zones remain refused.
- `/admin/search-indexes`, without query parameters, returns the native disabled shape `{search_indexes:[],enabled:false}` for this profile. It does not expose global index schemas, status, counts or Company data, and does not permit global search, reindexing or index administration.

An inactive User may additionally read exact `GET`/`HEAD /admin/users/me`, delegated to native authentication with only `id,first_name,last_name,email,avatar_url,created_at,updated_at`; arbitrary metadata and role/user expansions are excluded. Exact `GET`/`HEAD /admin/b2b/sales-representative-context` remains informative so the interface can show the inactive state. All other business/catalogue/document/report reads, other-user access, writes and unsupported bootstrap requests are refused with 403. This applies to inactive profiles whose stored mode is either open or restricted; absence of an active portfolio never restores unrestricted access.

These exceptions disclose shell metadata only. They do not bypass native permissions, synthesize roles or authorize an Order/Company from a client-controlled path or historical attribution. API keys whose creator became restricted/inactive remain denied as described above.
