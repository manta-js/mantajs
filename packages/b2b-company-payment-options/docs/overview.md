# Company Payment Options: scope and responsibilities

> Historical edition: `@b2b/company-payment-options@0.2.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](compatibility.md) and [installation](installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Offer named payment agreements to companies, preserve accepted installment schedules and reconcile real native payment movements. Core supplies current company membership and order context. This plugin supplies commercial policy; providers and the host collect money.

A payment option is a unique business code, not merely a provider ID; multiple offers can use one provider. Shop defaults, historical company grants, company allow/deny and draft-only allow/deny produce effective offers, filtered by technical provider availability. An accepted schedule freezes the offer, total, currency and provenance. CompanyGroups are not involved in this resolution. Card/SEPA mandate capture, off-session consent, invoicing, accounting, reminders and automatic future collection remain host/provider responsibilities.

See [use cases](use-cases.md) for supported/extension boundaries and [compatibility](compatibility.md) before adoption.
