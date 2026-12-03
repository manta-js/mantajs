# Install and extend the Dashboard

Install the exact npm version, preserve the application configuration and run the normal Medusa Admin build.

@mantajs/dashboard 1.0.2 · Medusa 2.23.1

## Install the package

Start from a functioning [Medusa 2.23.1 application](https://docs.medusajs.com/resources/create-medusa-app). Install the package and wrap the existing `admin` options in `medusa-config.ts` with the helper. Build the Admin and check Settings > Commerce and a Company page with Core enabled.

```sh
npm install @mantajs/dashboard@1.0.2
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

Existing Medusa Admin widgets and routes use the normal discovery mechanism. A plugin can register a B2B route and a menu entry. To own the Dashboard source in your application, use the eject command and point withB2BDashboard at the copied source. The full reference documents configuration, compatibility limits and rollback.

```bash
npx b2b-dashboard eject
```

## References

- [dashboard](../../index.md)
