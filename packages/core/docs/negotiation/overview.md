# Negotiation domain — Core 1.0.5

The shared engine lives in Core; Quotation and Sales Proposals supply the business interfaces. A commercial record binds one Company to a native Medusa draft. A buyer can request a quotation from a Company cart, discuss it, reject or cancel the request, or accept a published offer. Native Medusa modules/providers calculate products, stock, taxes, promotions, shipping and payment effects.

A private merchant preparation is invisible to Store. Publishing exposes its snapshot without converting the draft. A saved revision changes working status to `draft` and preserves `stage=negotiation`; Store keeps the previous public snapshot and cannot accept that private revision. Draft orders contains preparations; Sales proposals and Quote requests contain engaged negotiations.

Opening or cancelling a pending native editor does not itself create a commercial revision. Native pending/requested changes block acceptance and publication until committed or cancelled. A direct commercial write or confirmed native edit starts the private revision. Cancelling an editor never implicitly republishes an already saved private revision.

A customer RFQ can be cancelled from `requested`, `draft`, `published` or `changes_requested`, including after expiry. `cancelled` is terminal and retained, with its draft, source cart, snapshots and history. Legacy Store RFQ rejection also records terminal cancelled. Store merchant-origin rejection and Admin rejection keep their existing separate, revision-reopenable decisions. A confirmed negotiation requires the native Order's separate cancellation/refund procedures.

Publication sends no implicit email. Optional delivery is a [separate action](delivery.md); follow-up/outbox entries have no automatic reminder dispatcher. Acceptance is not payment receipt. The separate `payment` projection reports the linked native Order's current payment status; only captured funds display as Paid. Authorized, partially paid, refunded and unavailable states stay distinct.

## Shared engine and separate business plugins

Install Quotation for customer initiation and Sales Proposals for merchant initiation, independently or together. They preserve one record when a merchant answers an RFQ. Core alone enables neither origin nor negotiation menus; a [custom backend capability](extensions.md) can enable an origin without a facade. Company carts, private drafts and promotion context belong to Core. Installing/removing a facade changes availability, never historical origins or decisions. See [API](api.md) before choosing legacy copy versus transfer routes; an available route is not proof of a qualified storefront journey.

Core 1.1.0-alpha.3 separates the [commercial agreement from actual order placement](acceptance.en.md). An Employee may accept an offer without purchasing; later placement spends the authenticated Buyer’s own Company authorization, using the real native Draft and its durable attempt.
