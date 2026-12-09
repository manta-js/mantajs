---
title: "Install Dashboard"
lang: "en"
publicURL: "https://mantajs.com/docs/dashboard/installation/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/dashboard/installation.md"
---

# Install Dashboard

Source: https://mantajs.com/docs/dashboard/installation/

As the application developer, install the optional Dashboard package and configure Medusa to build its merchant interface. Keep your existing Admin options, rebuild, then sign in and check the company or mixed navigation. Install Core as well when you need company accounts.

<a id="requirements"></a>
## Prerequisites

You need a working Medusa application. If you haven’t created one yet, follow [Create Medusa App](https://docs.medusajs.com/resources/create-medusa-app). Check the [supported versions](../compatibility.md) before installing.

Dashboard works without Core and uses the usual Medusa menu. To manage companies, install Core first: see the [Quickstart](../quickstart.md).

Use the Dashboard version matching your Core version; see [compatibility](../compatibility.md).

<a id="install"></a>
## 1. Install Dashboard

Install Dashboard for its B2B or mixed navigation.

<a id="install-1"></a>
### Install the package

```bash
npm install @mantajs/dashboard@1.0.4
```

<a id="or-edit-the-config-by-hand"></a>
## 2. Configure the Admin

Import `withB2BDashboard` in `medusa-config.ts`. This configuration function takes your existing `admin` options and selects Manta Dashboard for the build. Pass those options inside `defineConfig`, keeping any Vite function, `backendUrl` and `storefrontUrl`. If there is no `admin` property, add `admin: withB2BDashboard({})`.

medusa-config.ts

```typescript
// medusa-config.ts
import { defineConfig } from "@medusajs/framework/utils"
import { withB2BDashboard } from "@mantajs/dashboard/config"

module.exports = defineConfig({
  // Keep your existing application configuration and plugins here.
  admin: withB2BDashboard({
    // Keep your existing admin options here.
  }),
})
```

Dashboard replaces the Admin during the build. Do not add it to `plugins`; it has no database migration.

<a id="build-and-start"></a>
## 3. Build and start

Build the application, then start the development server:

```bash
npx medusa build
npx medusa develop
```

Open your usual Medusa Admin URL and sign in. With Core installed, the **B2B** section gives you access to company pages. Without Core, Dashboard uses the usual Medusa menu.

<a id="check"></a>
## 4. Check your installation

With Core installed, open **Settings → Commerce**. In **B2C and B2B** (the default), the sidebar shows B2C and B2B sections. In **B2B only**, only B2B purchasing entries are shown. Native catalogue and inventory pages stay shared.

[Commerce modes](commerce-modes.md)
