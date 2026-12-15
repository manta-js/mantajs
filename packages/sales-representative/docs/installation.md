# Install and operate Sales Representative

This candidate targets Medusa 2.23.1, Node >=22.22.0 and Manta Core 1.1.0-alpha.3. Install the matching packages with your application's package manager. Follow the [plugin and module configuration](../README.md), then run `npx medusa db:migrate` before starting the backend. Plugin registration installs the Core capability; no extra representative authentication provider is required.

Company representatives are native Admin Users. In the native Admin, open a Company, select its representative, and save. Company update permission and a global merchant context are required. The Core pages provide optional My companies and My orders tracking filters with normal pagination. Clearing a filter restores the ordinary native permissions; a tracking selection is not an ACL.

The module stores representative assignments and their audit, plus prepared and committed responsibility facts. One Company has at most one current representative. A committed fact preserves the placement actor, source, native amount and responsibility; reassignment never rewrites it. Back up these tables together with Core Order contexts and native Users/Orders. Historical Orders without prepared facts remain unassigned.

Migrations are native and additive for this unpublished plugin’s schema. Its advanced legacy prototype is not an upgrade source. Replay preserves existing facts. A rollback refuses to remove nonempty attribution or assignment history; export and reconcile it first. To stop using the plugin, remove its registration and module configuration only after reviewing downstream tracking dependencies. Do not erase the retained audit to make rollback succeed.

The server capability and SQL portfolio bridge are privileged backend integration points. Store customers cannot set a representative or supply placement attribution. No separate customer-facing portal, commissions, CRM or restricted external-user role is implemented. Both Manta starters use the ordinary Company purchase paths; representative assignment and filters are merchant Admin features.

The source candidate is not a publication receipt. Qualify the exact Core and plugin archives, native Admin assignment/filter/pagination, actual Order placement, reassignment, replay and unassigned historical Orders before promoting a composition. The focused service/migration tests alone do not prove a connected UI journey. See the [API and lifecycle](index.md).
