# Extend Core backend negotiation

[Reference](index.md) · [Security](security.md) · [Confirmation](reference.md#commercial-writes-and-confirmation-commit)

The public backend entry is `@mantajs/core/negotiation`, usable without either facade. Importing it creates no UI/role. CRUD services and technical helpers assume trusted backend code; enabling a capability never authorizes an actor.

<a id="activer-son-propre-usage"></a>
## Enable a custom usage

In a backend loader after module registration, register the capability once:

```ts
import { registerNegotiationFeature } from "@mantajs/core/negotiation"

registerNegotiationFeature(container, {
  id: "custom-sales-process",
  origins: ["merchant"],
})
```

IDs start with a lowercase letter, then lowercase letters/digits/hyphens, at most 64 characters. Origins is nonempty and contains only customer/merchant. Invalid or duplicate registrations and objects using reserved quotation/sales-proposals IDs fail startup. Configuration is copied/frozen on that service instance. The two official string registrations remain their activation contract. `negotiationFeatures(container)` reports enabled origins; `assertNegotiationOrigin` refuses absent ones.

This activates the existing commercial model, not an arbitrary state machine. The caller owns its routes/workflow/UI and must authenticate the actor, authorize permissions and validate Company context before each operation. For Customer access:

```ts
import { requireCompany } from "@mantajs/core/workflows"

// Derive authenticatedCustomerId from the verified native session, never the body.
await requireCompany(container, companyId, authenticatedCustomerId)
```

Merchant/system callers also need application authorization; omitting Customer is no authorization shortcut.

<a id="surface-publique"></a>
## Public surface

| Export | Contract |
| --- | --- |
| registerNegotiationFeature, negotiationFeatures, assertNegotiationOrigin | Enable backend origins/refuse absent ones; no ACL |
| NegotiationFeature, NegotiationOrigin | Registration/origin types in shipped declarations |
| confirmProposition, ConfirmPropositionInput | Secure confirmation wrapper; prepare payments inside withPropositionLease |
| withPropositionLease | Negotiation write exclusion, never Company authorization |
| generatePublishedOfferDocumentWorkflow | Published-offer generation with configured optional Documents/profiles |
| projectPublishedOfferDocument, generatePublishedOfferDocument | Immutable projection/backend generation; authorize caller first |
| assertRevision, assertTransition | Existing commercial revision/transition validation |
| lifecycleOf, lifecycleView, isStoreVisible | Lifecycle derivation/projection, not membership authorization |
| NegotiationService | Module service type for trusted backend callers |

Use the distributed declarations and [confirmation reference](reference.md#commercial-writes-and-confirmation-commit). The confirmation wrapper cannot retroactively serialize payments prepared outside its lease. It also refuses native pending/requested edits before effects; cancelled is terminal. Raw b2b-confirm-proposition remains internal. Never bypass it through bound-draft deletion/conversion or purchase-hold CRUD.

Technical `@mantajs/core/negotiation/lib/*` exports support shipped integrations without general stability or unauthenticated security guarantees. HTTP handlers are adapters, not authorization-free primitives. Commercial events are durable outbox rows without a universal dispatcher or exactly-once subscriber guarantee.

<a id="interfaces-et-intégrations-facultatives"></a>
## Interfaces and optional integrations

Core exports no negotiation/admin-ui. Facades own components/native editors and use host peers. Documents templates/libraries/providers belong to the application ([Documents](documents.md)); native Notification transport has its [own contract](delivery.md). Sales attribution is separate: without Sales plugin no attribution callbacks/portfolio filtering are installed. Existing sales facts/document requester checks retain their scope/revocation rules.

<a id="portée-des-capacités-personnalisées"></a>
## Custom capability scope

Registration enables origins application-wide, including shared HTTP APIs. Its ID identifies registration only; it partitions neither records, permissions nor workflows. Custom restrictions applied only to a plugin's own route do not protect shared Core entry points. Enforce them on all relevant entry points or avoid shared activation until that integration is implemented. No isolated custom workflow model is supplied.
