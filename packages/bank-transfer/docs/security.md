# Trust, authorization and refusals

Customer tokens identify an owner, not trusted policy. Never sign a client-provided BankContext or expose `context_secret`. Server workflows resolve settings and commercial digest before signing. Bound proof lookup checks both resource and proof ID; Store projections expose no bytes/public URL. Payload/magic/MIME checks enforce decoded size and supported types. Proofs contain personal/financial documents: set an explicit retention policy and protect backups. No automatic retention or document deletion schedule is supplied.

Preserve native ownership, business-resource refusal, freshness digest and release gates when calling services directly. Changing destination/items/amount invalidates evidence. Merchant review and actual receipt require different actions. A malicious buyer cannot mark paid; native bank-provider capture/refund deliberately fails. Use receipt keys and reread native ledger after interruption. API no-store does not prevent an application from leaking data into a shared cache; keep response caches per request/user.

See [API](api.md) for entry points and [operations](operations.md) for recovery.
