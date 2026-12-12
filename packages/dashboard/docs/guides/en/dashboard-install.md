> Candidate1.0.6: use the [local candidate installation](../../installation.md). Version1.0.4 installation examples below are historical and do not assert availability or acceptance of1.0.6.

# Install and extend the Dashboard

Install the exact npm version, preserve the application configuration and run the normal Medusa Admin build.

@mantajs/dashboard 1.0.4 · Medusa 2.23.1

## Install the package

Start from a functioning [Medusa 2.23.1 application](https://docs.medusajs.com/resources/create-medusa-app). Install the package and wrap the existing `admin` options in `medusa-config.ts` with the helper. Build the Admin and check Settings → Commerce and a Company page with Core enabled.

```sh
npm install @mantajs/dashboard@1.0.4
```

```ts
import { withB2BDashboard } from "@mantajs/dashboard/config"
// defineConfig: wrap the existing admin options
admin: withB2BDashboard({ /* existing admin options */ })
```

```sh
npx medusa build
npx medusa develop
```

## Add routes, widgets and overrides

Existing Medusa Admin widgets and routes use the normal discovery mechanism. A plugin can register a B2B route and a menu entry. To own the Dashboard source in your application, use the eject command and set the `ejected` option in the second argument, for example `withB2BDashboard({ /* existing admin options */ }, { ejected: "./b2b-dashboard" })`. The [detailed guide](../../dashboard-guide.md#eject) covers ejection and configuration; [operations](../../operations.md) describes removal and restoring the previous host configuration.

```bash
npx b2b-dashboard eject
```

## References

- [dashboard](../../index.md)
- [Ejection and configuration](../../dashboard-guide.md)
