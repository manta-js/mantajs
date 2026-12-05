# Public extensions

The facade activates the merchant origin by calling `registerNegotiationFeature(container, "sales-proposals")` from `@mantajs/core/negotiation` during workflow discovery. Applications install the facade rather than calling this bootstrap themselves. A duplicate registration is a configuration error; registration never grants Company access.

Trusted backend integrations use `confirmProposition` and `ConfirmPropositionInput` from `@mantajs/core/negotiation`. Preserve its financial lease, observed revision, native draft identity, expiry, actor authorization and payment preparation contract. Read the installed Core `docs/negotiation/extensions.md` and `reference.md` before invocation. Raw internal workflows and module CRUD are not permission-free Store entry points.

The facade owns and compiles its Admin editor components. They import the host Medusa UI/dashboard peers and do not ship a private ExtensionContext. No engine Admin source import is required, and this facade exports no backend service or workflow API. Do not import its frontend code in server handlers.

Shared data, document projections, commercial outbox and optional email delivery are owned by Core's negotiation backend. The Core entry also exports `generatePublishedOfferDocumentWorkflow`; application-owned Documents providers/templates remain optional. Refer to Core's negotiation document and delivery contracts for authorization and immutable published sources. An outbox row never proves exactly-once external delivery.

A custom integration can use Core without either business facade through the documented backend primitives; it must define and enforce its own trusted actor and domain policies. Internal wildcard paths are not a general stability promise.
