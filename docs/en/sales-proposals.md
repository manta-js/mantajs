---
title: "Sales Proposals"
lang: "en"
publicURL: "https://mantajs.com/docs/sales-proposals/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/sales-proposals.md"
---

# Sales Proposals

Source: https://mantajs.com/docs/sales-proposals/

Let your merchant team prepare an offer for a company buyer. Sales Proposals makes the native draft available for the buyer to discuss or accept, using Core’s shared negotiation engine. Install the plugin, then follow the linked recipe to confirm the same native order without treating acceptance as payment.

<a id="installation"></a>
## Install and register

Use a working Medusa 2.23.1 application with Core 1.0.5 and Sales Proposals 1.0.0. This plugin is a business facade: it adds its own entry points and screens to the negotiation engine in Core. Node 24 was used for qualification. Before migrating an existing application, back up its database and keep its existing configuration and lockfile.

```bash
npm install --strict-peer-deps @mantajs/core@1.0.5 @mantajs/sales-proposals@1.0.0
```

Add these entries to the existing plugins array in medusa-config.ts. Keep only one Core registration.

```typescript
plugins: [
  // Preserve your other plugins.
  { resolve: "@mantajs/core", options: {} },
  { resolve: "@mantajs/sales-proposals", options: {} },
],
```

```bash
npx medusa db:migrate
npx medusa build
npx medusa develop
```

Do not register @b2b/proposition-management alongside Core: that would duplicate the shared modules. Dashboard 1.0.4 is optional; configure it with the withB2BDashboard function described in its installation guide. This plugin leaves PDF generation, email delivery and payment-provider configuration to your application.

<a id="api"></a>
## API and authorization

The Admin API is for merchant operations: authenticate a native Medusa User with a session or bearer token. The Store API is for the customer storefront: authenticate the Medusa Customer and send a publishable API key. That customer must still be an active Buyer of the Company named in the URL. A contact record or ID alone gives no Store access.

```bash
curl --fail-with-body "$BACKEND_URL/admin/b2b/sales-proposals?limit=20&offset=0" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

Set BACKEND_URL to your Medusa backend URL and ADMIN_TOKEN to the merchant’s authentication token. The list response includes propositions and the plugin’s named collection, count (total matching records), offset (records skipped) and limit (page size). Append /:id for detail or /:id/print for the printable data. The print endpoint returns JSON; your application handles PDF rendering.

Read the [Core negotiation contract](https://mantajs.com/releases/core/1.0.5/r2/docs/negotiation/api.md) before writing an action. revision is the commercial offer’s version; draft_version is the native draft’s version observed before sharing. For a cart transfer, fingerprint identifies the cart state returned by the preview. Use returned values rather than inventing them. An idempotency key identifies one transfer attempt: retry it only with its original intent and body. Current Company membership is checked again on retries.

Cancelling a customer RFQ is final: its native draft and history remain, but it cannot be reopened or confirmed. Acceptance (confirmed) is separate from payment, whose status comes from the native Medusa Order. Access from another Company or a revoked Buyer is refused. After a conflict, read the current state and review the changed terms before deciding on a new action; do not silently accept a newer revision.

<a id="reference"></a>
## Published reference and limits

[npm package](https://www.npmjs.com/package/@mantajs/sales-proposals/v/1.0.0) · [Publication identity](https://mantajs.com/releases/sales-proposals/1.0.0/r2/distribution.json) · [Detailed API](https://mantajs.com/releases/sales-proposals/1.0.0/r2/docs/api.md) · [Operations](https://mantajs.com/releases/sales-proposals/1.0.0/r2/docs/operations.md) · [Extension points](https://mantajs.com/releases/sales-proposals/1.0.0/r2/docs/extensions.md).

The publication identity links the reference to an exact npm version and its archive checksums. Follow the detailed API and recipe for your installed versions. Other Medusa versions, Medusa Cloud and Enterprise require separate qualification. The local campaign used test providers; it did not qualify real payment providers (PSP), email servers (SMTP) or load guarantees.
