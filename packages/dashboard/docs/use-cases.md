# Reproducible synthetic integration recipes

Install the archive in a disposable native Medusa 2.25.9 consumer aligned with UI 4.3.16, Node 24.14.1 and npm 11.21.3, run inventory/dry-run and select the helper. Add one ordinary Admin widget with `defineWidgetConfig({zone:'order.details.after'})` and one `/b2b/reports` page with `defineRouteConfig({label:'Reports'})`. Build and open the actual Admin; route/widget discovery should use the shared Query client. With matching Core installed, switch Commerce mixed→b2b_only and check native/B2B navigation and direct-route redirects. Without Core, verify native fallback rather than assuming B2B data exists.

Negative cases: competing dashboard alias, incompatible installed version, existing installer backup, ejection into `src/admin` or existing directory, unavailable native permissions and unavailable company API rights. Preserve backend refusals. Eject into a new directory, select `{ejected:'./b2b-dashboard'}`, change a synthetic translation and rebuild. Revert consumer config/remove disposable ejection after the check. These are reproducible acceptance recipes; these instructions alone are not a browser receipt for the current 1.1.0-beta.9 archive.

Do not use real customer data or treat a synthetic receipt as real settlement. Keep fixtures in an application-owned disposable environment. These instructions do not require the source monorepo.

## Choose the commerce mode

Open Settings → B2B → Commerce type, choose the store mode and save. Reload to verify the durable setting. **B2C and B2B** (`mixed`) keeps the two commerce sections; B2B-only mode routes the corresponding native merchant entries to their B2B counterparts. This is a store setting, not an authorization grant.

![Mixed commerce saved in the running Manta Dashboard](images/mixed.png)

![B2B-only commerce saved in the running Manta Dashboard](images/b2b.png)

These historical captures use the integrated Medusa 2.23.0 candidate with synthetic data. The browser recipe saved both modes, reloaded each and restored the initial setting.
