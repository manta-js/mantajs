# Installation and upgrade

## Supported target

The package targets Medusa/framework/CLI2.23.1 and Manta Core 1.1.0-alpha.3. Its engine requires Node>=22.22.0; the current local toolchain uses Node24.14.1. A version requirement is not a claim that every supported engine/composition has been qualified.

Admin peers are UI4.3.1, Admin SDK/icons/dashboard/JS SDK2.23.1, React/React DOM^19.3.1, React Router7.18.5, i18next27.1.1 and react-i18next18.0.1. React Hook Form7.92.0 is a direct dependency. Consult package.json for the complete machine-readable contract.

## Add a validated archive

Start with an existing Medusa application with Manta Core configured. Obtain the validated Lists tarball for the chosen candidate; this guide does not assert registry availability.

```sh
npm install ./mantajs-lists-0.1.0.tgz
```

Add these entries to the application's existing `medusa-config.ts` plugin/module arrays; keep the existing native and Core entries:

```ts
// plugins
{ resolve: "@mantajs/lists", options: {} }

// modules: the module's native key is "lists"
{ resolve: "@mantajs/lists/modules/lists" }
```

There are no plugin options to configure. Lists requires the native database, Customer/cart/product/locking infrastructure of the application and Core for Company authorization and extension registration. It adds no payment, mail, external storage or scheduled-job provider.

```sh
npx medusa db:migrate
npx medusa build
```

Restart the application using its normal deployment procedure. Native workflow discovery registers Lists after the modules load. Missing Core/Lists prerequisites fail installation instead of leaving partially available capabilities. A separate manual call to the plugin's loader is unnecessary.

## First checks

Use a current native User session with `store:read` to open `/app/lists` and `/app/settings/lists`; mutations require `store:update`. Create a draft template, add a real variant, publish it, then use an authenticated synthetic Customer to read it. Check the [API examples](api.md) with a publishable key; no Customer session is needed to read the four public usage flags.

Storefront UI is an application integration. Configure personal/Company navigation, authenticated cart selection and disabled usages against these APIs. Qualify the exact starter, backend, package versions, seed and capability set separately.

## Upgrade and removal

Back up the application database before installing a newer validated archive. Stop incompatible traffic using the application's normal release procedure, replace the package, run native migrations and rebuild/restart. Verify existing lists, quantities, ownership and independent copies after upgrade. Disabling features is the reversible way to suspend Store usage.

The initial migration creates `saved_list`, `saved_list_item` and `lists_settings`. Its down migration refuses rollback if any saved-list record exists, including soft-deleted lists. An empty rollback drops these tables, including settings. Do not treat package removal or a schema reset as a migration strategy. Keep the module configured while data must remain readable; use a validated backup/restore procedure for recovery.

The optional retry-safe `/cart-intents` surface additionally requires native Redis workflow storage and an explicitly default native Redis locking provider. Follow [the intent contract](cart-intents.md); a missing durable configuration returns503 before the mutation.
