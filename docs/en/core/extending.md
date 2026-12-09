---
title: "Customise Core"
lang: "en"
publicURL: "https://mantajs.com/docs/core/extending/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/core/extending.md"
---

# Customise Core

Source: https://mantajs.com/docs/core/extending/

Add your application’s purchasing rules, create company orders from backend code or synchronise changes with another system. Choose an extension point below and follow its example, including the caller’s permission checks.

<a id="entry-points"></a>
## Choose a customisation

| Need | Use |
| --- | --- |
| Control company creation or buyer activation | `validateRegistration` for Store company creation; `validateBuyerGrant` for Admin buyer activation. |
| Refuse a purchase with your own rule | `validatePurchase` extension. It can only refuse. |
| Add a price or promotion attribute | `commercialContext`, with declared `commercial_keys`. It also runs for B2C: return company-specific benefits only when `input.commerce_type === "b2b"`. |
| Create an order or a draft order from the backend | `createCompanyOrderWorkflow`, `createCompanyDraftOrderWorkflow` from `@mantajs/core/workflows`. |
| Protect your own Store route | `requireCompany`, `requireCart`, `readCompanyOrder` helpers. |
| Synchronise company or buyer changes with another system | A Medusa subscriber for the corresponding Core event. Use `event_id` to avoid processing the same event twice. |

<a id="register-an-extension"></a>
## Register an extension

An extension is application code that Core calls at a documented step. Register optional validators (functions that can refuse an operation) and commercial-context contributions with the extensions option. Start with the [Core extensions reference](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/extensions.md).

Validators can refuse an operation by throwing an error. commercialContext supplies attributes to Medusa’s pricing and promotion rules; it grants no access. Validators may run more than once, so keep them free of side effects: do not write data, send email or trigger external actions. Direct CRUD service calls (create, read, update and delete) are privileged backend operations and do not run these validators.

<a id="register-an-extension-2"></a>
### Example: disable company creation from the storefront

For a portal where your team creates companies in the Admin, this validator refuses company creation from the storefront.

src/b2b/manual-registration.ts

```typescript
import type { B2BExtension } from "@mantajs/core/extensions"

export const manualRegistration: B2BExtension = {
  id: "app.manual-registration",
  validateRegistration() {
    throw new Error("Company registration is managed by our team")
  },
}
```

Import the validator in `medusa-config.ts` and add it to Core’s `options.extensions` array in your existing `plugins` configuration:

medusa-config.ts

```typescript
import { manualRegistration } from "./src/b2b/manual-registration"

// Inside defineConfig({ ... }), keep your other plugins and options.
plugins: [
  {
    resolve: "@mantajs/core",
    options: { extensions: [manualRegistration] },
  },
],
```

<a id="company-orders-and-drafts"></a>
## Create company orders and drafts

Use `createCompanyOrderWorkflow` or `createCompanyDraftOrderWorkflow` from `@mantajs/core/workflows` in your backend. For an existing cart, `prepareCompanyCartDraftWorkflow` can copy it to a draft order or transfer it. The `transfer` mode blocks further buyer changes (state `transferred`). It does not transfer an existing order.

An interrupted preparation can enter `needs_recovery`; there is no automatic repair. See the [Core extensions reference](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/extensions.md) for inputs and recovery behaviour.

<a id="authorize-backend-calls"></a>
## Authorise backend calls

Authenticate and authorise the caller before invoking backend workflows. Pass the customer ID from authentication to `requireCompany` and `requireCart`, never an ID supplied in the request body. Calling Query or a generated CRUD service does not check the caller’s access.

Apply access rules to lists, detail views, writes and exports. `readCompanyOrder` without a customer ID is reserved for an already authorised backend caller.

<a id="events-and-hooks"></a>
## Events and subscribers

A subscriber is a backend function called when an event occurs. Create a [Medusa subscriber](https://docs.medusajs.com/learn/fundamentals/events-and-subscribers) in src/subscribers to synchronise company and buyer changes with your CRM or another service. Core also emits b2b.order.placed after linking an order to its company. Use event_id to avoid processing the same event twice.

An event can be delivered more than once, and delivery is not guaranteed after a crash. For synchronisation that must recover missed changes, reconcile your external system with Core’s stored data.

The [Core extensions reference](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/extensions.md) lists the events, payloads, transaction boundaries and available Core extensions.

<a id="versioned-reference"></a>
## Detailed versioned contract

Use this bilingual guide to choose an integration path and follow the examples. For every field, public export and limit, open the English reference matching your installed version: [Core 1.0.5 publication identity](https://mantajs.com/releases/core/1.0.5/r2/distribution.json) · [Complete versioned reference](https://mantajs.com/releases/core/1.0.5/r2/docs/index.md). Preserve access checks when calling Medusa workflows.
