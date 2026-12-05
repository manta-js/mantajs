# Transactional delivery of a published offer

Publishing makes an offer available in the portal. Email delivery is a separate application-configured native Medusa Notification action; a queued request proves no email receipt. This page describes b2b_offer_delivery, not file generation. Optional [Documents](documents.md) generates/stores frozen-publication PDF/XLSX via File and authorized download; no attachment is required.

Core discovers `b2b_offer_delivery`, exported by `@mantajs/core/modules/b2b-offer-delivery`, disabled by default. Configure that same module identity with `{ email: { enabled: true, template: "your-offer-template" } }`, migrate its table and configure a native Notification email provider separately. Do not duplicate the module or keep the separate engine plugin. The engine imports no external provider. Missing configuration refuses requests; a missing provider records failure without invalidating the publication. Development transport is simulated, never proof of a real email.

Authenticated Admin `POST /admin/b2b/companies/:company_id/propositions/:proposition_id/delivery-requests` requires Idempotency-Key (16–128 characters) and exactly `{ "revision": 2, "channel": "email" }`. The client cannot choose the recipient. First response is 202, identical replay 200. GET on that path returns `{delivery_requests:[...]}`, at most 100. Quotes aliases share the contract; Store has no delivery-request route.

`process-offer-deliveries` handles at most 25 requests per pass. Under the financial lease it rechecks publication/revision/expiry, active Company, current Buyer access when a Customer exists and native transaction contact. The published snapshot email must match current transaction contact. Templates receive only server-derived company_id, proposition_id and revision; trusted application code builds its portal link/domain.

States are pending, submitted, failed, superseded and requires_review. Submitted means provider acceptance, never receipt/read. A new revision, cancellation or revoked access prevents pending delivery; delivery states do not change commercial stage.

Before the external native call the request durably becomes requires_review. An interruption/unknown result causes no automatic resend. A native success receipt recovers submitted without resending; failure stays failed and pending stays for review. Historical Medusa 2.22.5 receipt behavior does not qualify 2.23.1. No native notification retry is treated as an idempotency guarantee: inspect receipts/provider before a human chooses a new request. Preserve idempotency keys during recovery.

Persisted errors are stable codes, never raw provider exceptions. Native details remain in protected Admin. Qualify providers with synthetic recipients; unit tests send no real email. Without a recipient Customer, Company/contact checks apply without creating a fake Buyer. Browser printing uses the public snapshot and no File/generation receipt; it marks no email sent. Server documents use Documents separately. Optional Dashboard organizes facade tables under Orders; the shared engine creates no duplicate menu.

## Shared branding and built-in transactional templates

The Notification provider remains responsible for transport. Configure its template ID as before, or add `email.render` to the offer-delivery module options to supply native Notification `content` (`subject`, `html`, `text`). This is trusted application configuration, never an Admin/Store request field. The provider must consume `content`; providers that only use their remote template need the corresponding remote template instead.

```ts
import { renderCommercialEmail } from "@mantajs/core/negotiation/lib/transactional-templates";

const offerDeliveryOptions = {
  email: {
    enabled: true as const,
    template: "manta-offer-published",
    render: ({ company_id, proposition_id, revision }: {
      company_id: string; proposition_id: string; revision: number;
    }) => renderCommercialEmail({
      event: "offer.published",
      locale: "fr",
      brand: { name: "Example Store", contact_email: "sales@example.invalid" },
      offer: {
        reference: `${proposition_id} / ${revision}`,
        company_name: company_id,
        action_url: `https://shop.example.invalid/companies/${encodeURIComponent(company_id)}/offers/${encodeURIComponent(proposition_id)}`,
      },
    }),
  },
};
// Configure the existing b2b_offer_delivery module from
// @mantajs/core/modules/b2b-offer-delivery with offerDeliveryOptions.
// Keep one module instance and configure your Notification provider separately.
```

Adapt the portal route to your storefront and resolve a display name in trusted application code if needed. The same renderer supports `quotation.requested`, `offer.accepted`, and `negotiation.closed`, in French or English. Those events are templates available to your integrations; they are not automatically sent by this plugin. Their callers must authorize recipients and use an appropriate durable idempotency key. Avoid sending unpublished draft data or merchant-private notes.

The renderer escapes supplied text and rejects multiline subjects and unsafe action URLs. The delivery service validates the resulting content and renders before the durable external-send boundary. A rendering error produces `failed` with `offer_delivery_template_failed`, with no provider call and no raw exception persisted. `email.render` can return a Promise. Its frozen argument contains only server-derived Company/proposition IDs and the published revision; it cannot change the recipient, template ID, or native idempotency key.
