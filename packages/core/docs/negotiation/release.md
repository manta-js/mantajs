# Integrated negotiation — Core 1.1.0-alpha.3

[Reference](index.md) · [Installation](installation.md) · [Migration](operations.md#upgrade-from-the-separate-engine)

Core contains the backend formerly distributed as `@b2b/proposition-management`. Quotation 1.0.1 and Sales Proposals 1.0.1 candidates depend on Core `1.1.0-alpha.3` and own the business UI; Core adds no negotiation menu/widget. Persistent module identities `b2b_proposition_management` and `b2b_offer_delivery`, migration history and record/draft IDs remain unchanged. Never register the old engine alongside Core.

The engine includes terminal retained RFQ cancellation, reversible pending editor sessions and a native linked-order payment projection. It also retains the engine's existing payment compensation and Cart transfer protocols. Backend integrations use `@mantajs/core/negotiation`; old package imports are not compatibility aliases. Technical `negotiation/lib/*` exports are not stable general primitives or authorization boundaries.

Qualification and publication of the current exact archive remain pending. Historical 1.0.3 receipts and source hashes are not relabelled as 1.1.0. The current JSON release manifest records candidate identity; the scoped recipe receipt covers 115 HTTP API checks, while final distribution, browser, cold npm and registry qualification remain separate. Publishing requires its own mandate and registry/archive verification. Licence [MIT](../../LICENSE); preserve native notices in the packages owning their UI.

Report sanitized scenarios with exact versions and hashes through the application/distributor support. Exclude credentials, private customer data and bank proofs.
