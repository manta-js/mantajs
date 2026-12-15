# Domain and capabilities

[Reference](index.md) · [Data](data.md) · [Use cases](use-cases.md)

A person can buy personally and represent several companies. Company retains addresses, carts and history when an employee leaves. A B2B order remains a normal Medusa Order, assigned to Company through an OrderContext. Core reuses the Pricing, Promotion, Tax, Payment, Fulfillment and Inventory engines.

| Term | Meaning |
| --- | --- |
| Customer | Native Medusa customer record; authentication and passwords remain native. A guest contact may have no store account. Personal purchases remain personal. |
| Company | Active/suspended purchasing business account with a currency. |
| Buyer | Active/revoked membership between a Customer and a Company. |
| User | Native merchant identity, authenticated and authorized through Medusa mechanisms. |
| CompanyGroup | Static commercial audience; a Company can belong to several groups. |
| Creator | Person who started a cart; historical provenance. |
| Placement actor | Person or merchant who actually finalizes the purchase; may differ from the creator. |

## Provided contract

Active members of an active Company share its carts and history. A colleague can take over a cart; its historical creator is retained. Revocation blocks subsequent buyer calls with the existing session. It erases neither history nor a financial operation already in progress.

Core provides [Company applications, merchant review and employee invitations](admission.md). Review is the default: an application creates neither a Company nor a Buyer. Merchant approval activates the recorded authenticated applicant as a Buyer in the same transaction. Every default Admin addition and invitation for another person, including a registered account or another Company’s Buyer, requires native sign-in and explicit acceptance. Admin collects only email; the person owns their profile. Claim does not merge Guest identities by email. Immediate and invitation-only registration are persisted merchant settings. Core 1.1.0-alpha.3 adds [Admin and Employee roles](guides/en/company-roles.md) per Buyer–Company membership. Both can read the team; an Employee can invite only another Employee.

Company has one billing address and several shipping addresses. The phone number is address/transaction data; the order email is explicit. Company has no general `email`/`phone` fields. Addresses copied to Cart/Order and snapshots do not follow later address-book changes.

Pricing and promotions receive current `company_id`, `company_group_ids`, `commerce_type` and the effective channel. Personal CustomerGroups are excluded from B2B calculations without changing persisted identity. Global native rules still apply; Core introduces no “company > group > public” priority. Company membership alone implies neither a discount nor professional approval.

The Admin provides Companies, CompanyGroups, B2B orders and audiences. Details, payments, shipments, returns and refunds remain native. Company Draft Orders use the native Draft engine; the shared bilateral negotiation engine with publication/revision/expiration is included in Core. [Quotation and Sales Proposals](negotiation/index.md) supply their respective business UI and origin activation; Core alone adds no negotiation screen.

## Boundaries

Core provides no holding/subsidiary structure, inherited permissions, Company purchasing budgets, custom buyer roles, purchase approval process, departments or restrictive sales portfolios. Sharing a CompanyGroup grants no access to other Companies’ orders. A parent/child hierarchy requires an explicit contract and a tested extension.

Connected Manta and Forge supply `/business-invitation`; other applications supply an equivalent acceptance page configured by backend `MANTA_INVITATION_ACCEPT_URL`. Core supplies the invitation lifecycle and rendered React Email subject/HTML. On Medusa Cloud, leave email providers unconfigured to use automatic Medusa Emails; do not register a replacement Cloud provider. Outside Cloud, the CLI registers optional `@mantajs/core/notification-resend` only when both `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are explicit; existing Medusa applications register that native provider themselves. Core does not register a transport, and its business email-delivery setting defaults to off. Invitation notifications carry native rendered `content.subject`/`content.html` and only `{invitation_id,company_id,expires_at}` in `data`, never `invitation_url` or a raw token. PDF invoices, credit, payment schedules and real PSPs require their own integrations. A tax identifier in metadata creates no exemption. A channel distributes products; knowing it does not authorize Company access. A private portal combines Core's commerce/admission settings with its catalog and application policies.

The [five use cases and adoption decision](adoption.md) distinguish Core, application policy and add-ons. Compositions requiring qualification and historical evidence are distinguished in [compatibility](compatibility.md). A native capability or hook does not certify every provider or journey variant.

## Negotiation and promotions

Core owns the shared negotiation backend, native Draft/Order guards, Company promotion audience context and shipping promotion refresh. Quotation and Sales Proposals reuse that engine; native Medusa calculates discounts, taxes and totals. A personal CustomerGroup or client-supplied group cannot grant a Company discount. The published Core 1.0.5 edition added retained cancelled RFQs, reversible pending native editing and a separate native payment display; see [negotiation](negotiation/index.md). This source documents the unreleased Core 1.2.0 candidate; published manifests and earlier receipts retain their historical scope.
