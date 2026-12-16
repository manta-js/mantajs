# Company admission and team invitations

This candidate adds reviewed Company onboarding to Core. Native Medusa still owns Customer authentication, login and passwords. The storefront may create the native Customer inside its professional application form; it must not make the user register as a personal shopper first. In a mixed shop that same Customer can buy personally while a Company request is pending. A pending request never creates a Company or an active Buyer, and never grants Company catalogue or prices.

## Migration and compatibility

Run the normal native Medusa migrations for Core. Migration20261209090000 adds admission requests, team invitations and singleton admission settings. Migration20261209160000 adds registration modes, the issuance switch, invitation token issue times and Buyer revocation timestamps. Existing active Buyer rights are preserved. Previously inactive Buyers receive the migration time as their revocation cutoff, including inactive Buyers without invitations. Existing pending invitation tokens for these Buyers no longer authorize access; the merchant must rotate or issue a link after the upgrade to explicitly reauthorize them. Historical `updated_at` is not treated as a revocation timestamp. Keep a database backup. Rollback refuses to erase admission/invitation history; export and explicitly migrate records first.

**Behavior change:** POST `/store/b2b/me/companies` accepts its historical input and follows the same server policy as the admission API: **202 `{admission_request}`** in review, **201 `{admission_request,company,buyer}`** in immediate mode, and **403** in invitation-only mode. Both Store adapters reuse the registration workflow's existing frozen extension/native validation hooks. Trusted direct backend calls remain privileged; the generic HTTP workflow runner rejects policy workflows.

GET `/store/b2b/admission-settings` is an anonymous bootstrap endpoint (normal publishable key still applies), exposing only `{admission_settings:{registration_mode,invitations_enabled}}`. It never exposes delivery settings, acceptance URLs or credentials.

| Setting | Default | Meaning |
| --- | --- | --- |
| `registration_mode` | `review` | `review`, `immediate`, or `invitation_only`. |
| `invitations_enabled` | `true` | New invitation issuance and rotation only. Existing links remain valid until expiry or explicit revocation. |
| `enabled` | `false` | Legacy field: automatic email delivery only. A merchant can copy a link with emails disabled. |
| `accept_url` | `null` | Full storefront acceptance URL; required before invitation issuance or retry. |

The authenticated applicant consents by submitting their own Company application. Approval activates the request's recorded authenticated Customer as an active Buyer in the same transaction as Company creation/selection and the approved trace. It requires neither invitation issuance nor an acceptance URL, creates no first-contact invitation and sends no invitation notification. Reject and revoke remain available. Immediate mode creates a new Company, billing, the signed-in Customer's Buyer and an approved admission trace in one transaction, without an invitation. It never joins an existing Company by VAT, name or email. Duplicate admitted fingerprints require explicit merchant handling.

Mode changes affect new intake only. Existing Buyers, pending requests, and previously issued links are preserved; changing to immediate never approves old pending requests automatically. Pending requests continue to require explicit review after a mode change; approval activates their recorded applicant even while invitation issuance is paused.

Core supplies a standalone native Admin page at `/settings/company-commerce` for the persisted `mixed` / `b2b_only` commerce mode. It uses the existing `/admin/b2b/settings/commerce` API. The separate `/settings/company-access` page controls company registration and invitations. Manta Dashboard groups both pages under B2B above Developer; the native Admin lists them under Extensions. Dashboard is optional.

## Store application

Native Customer session or bearer authentication and the normal publishable API key are required. No company scope is required to apply.

POST `/store/b2b/admission-requests` with:

```json
{
  "legal_name": "Example Company",
  "vat_number": "FR123456789",
  "country_code": "fr",
  "currency_code": "eur",
  "contact": { "first_name": "Alex", "last_name": "Buyer", "email": "alex@example.test", "phone": "+33123456789" },
  "billing_address": { "address_1": "1 rue Exemple", "city": "Paris", "postal_code": "75001", "country_code": "fr" }
}
```

The contact email must match the signed-in native Customer. In the default review mode, success is 202 `{admission_request}`; immediate mode returns 201 `{admission_request,company,buyer}`. The request has `id`, `status` (pending/approved/rejected), `payload`, `company_id`, `reason`, `reviewed_at` and timestamps. GET the collection or `/:id` to follow the current Customer's own requests. Foreign requests return 404. A pending legal-identity fingerprint cannot be submitted twice; return to the existing request rather than retrying the POST automatically. Rejection includes a merchant reason and allows a new corrected request.

## Merchant review

Core supplies native Admin pages **Access requests** and **Invitations** even without Dashboard. A global authenticated User and native `b2b_company` read/update permissions are required. Company-scoped delegated Users cannot use these APIs.

Read `/admin/b2b/admission-requests` and `/:id`. POST `/:id/approve` with `{}` to create Company+billing, or `{company_id}` to explicitly reuse an existing Company after checking its legal identity. Approval returns `{admission_request,company,buyer}` and activates the request's `customer_id` as a Buyer. Existing Company selection requires an active Company and uses the recorded Customer ID, never a lookup by contact email. New Company approval reuses registration extension/native validation; existing Company approval reuses Buyer grant extension/native validation. If a matching earlier request was approved, explicitly select the existing Company instead of silently creating another. POST `/:id/reject` with `{reason}` to refuse a pending request. A processed request cannot be approved/rejected again.

A merchant can also create a Company using the normal Company Admin interface and invite colleagues without an artificial application. GET/POST `/admin/b2b/companies/:company_id/invitations`; POST `{email,expires_in_hours?}` (default72, maximum168 hours). The native Customer is not looked up or linked by email at this stage. Duplicate live invitations are refused; use the existing invitation's retry or revoke action. Lists expose delivery state and expiry, never a secret token or its hash.

Merchant invitation lists accept `q` (recipient email, maximum 254 characters), `status` (`pending`, `expired`, `accepted`, `revoked`), `order` (`email`, `created_at`, `token_issued_at`, `expires_at`, `accepted_at`, `revoked_at`, prefix `-` for descending), `limit` and `offset`. Search and effective expiry status are applied before count and paging. The initial `issuer`, `last_issuer` and `revoker` profiles distinguish the creation author from subsequent actions; `created_at`, `token_issued_at` and `revoked_at` retain their separate meanings. Profiles expose only native name/email and actor category. Missing historical latest/revocation attribution stays unknown; it is never filled with the initial author. Repeated revoke preserves the effective revocation actor/time.

Trusted backend callers of `changeCompanyInvitation(id, action, actorId)` must provide the acting native User ID. Store team lifecycle obtains its acting Customer from authentication. The Store DTO remains an explicit whitelist excluding these merchant monitoring profiles and actor identifiers.

The invitation create/retry response includes a private `token` and a configured `invitation_url`. Handle these as credentials, and never put them in analytics, console logs or a shared report. POST `/admin/b2b/invitations/:id/retry` rotates the secret and expiry using the invitation’s original chosen lifetime, invalidating the old link; delivery failures remain visible. Legacy lifetimes are derived from the issued-to-expiry interval rounded to whole hours within 1–168 hours, with a 72-hour fallback for invalid legacy data. POST `/:id/revoke` disables a pending invitation. Revoking an accepted invitation is refused: use the existing Buyer access controls to revoke an active membership.

Global merchant monitoring uses GET `/admin/b2b/invitations` across all visible Companies, and GET `/admin/b2b/invitations/:id` for a reloadable detail. Both require native `b2b_company:read`, an unscoped authenticated merchant context, and respect the Company sales portfolio. The global list adds optional `company_id` and exact normalized recipient `email` to the filters above; omit cleared optional filters. `limit` is1–100 (default20) and `offset` is non-negative (default0). Company visibility, effective status and email search are applied before count and pagination. Unknown/inaccessible Company filters and inaccessible invitation details return404 without exposing a foreign Company. No general unbounded Company directory is loaded to enrich a page.

Each global row includes `company:{id,name}` and `issuer`, `last_issuer`, `revoker` profiles with `{type,name,first_name,last_name,email}`. Names come from the corresponding native User or a retained Buyer/Customer in that particular Company; missing/deleted/ambiguous actors remain unknown. A membership in another Company does not identify a Company-member author for this row. The recipient email remains the native invitation identifier before an account exists. Actor and Company lookups are batched and bounded by the current page. Global reads whitelist fields and delivery codes; they never return tokens, token hashes, acceptance links, provider payloads or arbitrary delivery exception text. The existing per-Company API and create/retry transient private-link responses retain their contracts.

## Company team in the storefront

Every active Buyer of an active Company can view its team. Core 1.1.0-beta.1 applies [Company roles](guides/en/company-roles.md) to invitations: only an Admin may invite a colleague, who joins as a Member. Native Customer session/bearer authentication and the normal publishable key apply. Inactive Buyers, suspended Companies and memberships in another Company cannot use these routes. Responses use `Cache-Control: private, no-store`.

| Method | Route suffix under `/store/b2b/companies/:company_id` | Result |
| --- | --- | --- |
| GET | `/members` | `{members,count,limit,offset}` |
| GET | `/invitations` | `{invitations,count,limit,offset}` |
| POST | `/invitations` | 201 `{invitation,token,invitation_url}` |
| POST | `/invitations/:invitation_id/retry` | `{invitation,token,invitation_url}` |
| POST | `/invitations/:invitation_id/revoke` | `{invitation}` |

Both lists accept `limit` (1–100, default20) and `offset` (non-negative, default0). Members include active and inactive Buyers with `{id,company_id,customer_id,active,role,created_at,updated_at,customer}`. The native Customer projection is `{id,email,first_name,last_name}` or null if unavailable. Member ordering is `created_at ASC,id ASC`; invitations use `created_at DESC,id ASC`.

Invitation DTOs contain only `{id,company_id,email,status,role,expires_at,accepted_at,created_at,updated_at,delivery_status,delivery_attempts}`. Expired pending invitations display status `expired`. Lists and revoke never expose token hashes, secret tokens, links, metadata or internal actor identifiers. A missing or foreign invitation ID returns404 after Company membership authorization.

Creation accepts only `{email,expires_in_hours?,role?}` (default72, 1–168 hours); retry and revoke accept `{}`. Only an Admin may issue a Store invitation. Omit the role to grant Member access. The only permitted explicit value is `member`, the wire value of Member. A merchant must renew Admin invitations. Unknown fields and target Company overrides are refused. Creation and retry reuse the merchant invitation lifecycle and configured notification provider, including issuance settings, duplicate refusal, token rotation, expiry and delivery status. When issuance is paused, new invitations and retry are refused; active Admins can still revoke a pending invitation. An inactive Company cannot use any of these Store team routes, including revoke; the merchant retains its separate revocation controls.

Store mutations recheck the authenticated Customer's active Buyer inside their transaction after acquiring the Company row lock used by Buyer revocation. A revocation that commits before that lock is acquired prevents issue, retry and revoke even when an earlier HTTP membership check succeeded. Merchant Admin methods retain their separate authorization and revocation behavior.

Only creation and retry intentionally return the fresh private token and acceptance link. Present the link in a deliberate copy/share action and never put it in analytics, console logs or shared reports. Recipients use the same native identity claim and explicit acceptance flow described below. An accepted invitation cannot be revoked to remove its Buyer; membership removal remains a merchant operation.

## Native email notifications

GET/POST `/admin/b2b/admission-settings` manages the business settings
`{registration_mode,invitations_enabled,enabled}`. The acceptance page is an
integration setting: configure **`MANTA_INVITATION_ACCEPT_URL`** in the Medusa
server environment with the actual absolute URL of the connected MantaForge
**`/business-invitation`** page. It handles the opaque native invitation token,
sign-in/registration and Company access acceptance through the Core Store APIs.
The frontend neither decrypts nor signs the token and needs no manual secret key.
Do not use the Admin origin or an arbitrary login page as a substitute.

A nonempty ENV value has priority over the legacy singleton DB `accept_url`.
Empty ENV means unset; an invalid nonempty ENV refuses configuration instead of
silently falling back. Only HTTPS URLs without credentials, query or fragment
are accepted; HTTP is allowed on loopback for local connected review. No URL is
invented or auto-enabled. The configured URL must point to a deployed, connected
page before issuing usable invitations. Email delivery remains disabled by default.

Settings reads expose `accept_url_source` (`env`, `database`, `unset`) and
`accept_url_readonly=true`. The merchant sees an informational Customer account
page, managed by the storefront integration, and chooses business invitation/email
preferences. The merchant form never writes that URL. ENV is not copied into DB
when saving business flags, even if an old client round-trips the effective URL.
Legacy API writes may configure `accept_url` only when ENV is absent; the existing
DB value is preserved exactly during ENV-owned writes. A different attempted URL
override while ENV is active is rejected. GET retains native `b2b_company:read`;
POST retains `b2b_company:update` and an unscoped merchant context. Existing legacy
DB URL installations remain compatible. Approval of a self-submitted application and trusted low-level grants retain their
separate contracts. Default Admin buyer additions always require an acceptance URL.
Configure native email transport separately;
links may be deliberately shared privately while email delivery stays off.

Core uses native `Modules.NOTIFICATION.createNotifications`, **channel `email`**, template **`manta-company-invitation`**, with `to`, rendered **`content.subject`** and **`content.html`**, and exactly **`data:{invitation_id,company_id,expires_at}`**. The private invitation URL is in transient rendered content and the issuance response, never `data.invitation_url` or another persisted Notification data field. Applications do not implement this template ID themselves. Native Notification 2.23.1 stores delivery metadata but has no content column; restrict notification recipient/data access and retention.

On Medusa Cloud, leave email providers unconfigured for automatic Medusa Emails. Do not register a replacement Cloud provider. Outside Cloud, explicitly register optional `@mantajs/core/notification-resend`; the generated CLI backend does so only with both `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. A partial pair fails startup. Core itself does not register a transport or enable delivery. `MANTA_EMAIL_FROM` optionally supplies the permitted verified-domain Cloud sender; it never selects Resend. See [deployment prerequisites](#cloud-and-resend-deployment-prerequisites). Use capture or mocked transports for local qualification; they do not prove a real Cloud deployment, external delivery or inbox receipt.

Invitation creation or rotation commits before delivery. An invitation remains `pending` until the matching authenticated Customer explicitly accepts, independently of delivery status. Self-submitted application approval is a separate consented flow: it activates the recorded applicant and does not send an invitation. `not_sent/notifications_disabled` means email was not sent; the configured current link may be shared privately.

Delivery failures are nonfatal to invitation creation and retain its current manual link:

| `delivery_error` | Failure phase |
| --- | --- |
| `sender_configuration_invalid` | Invalid `MANTA_EMAIL_FROM`; no native notification call. |
| `notification_preparation_failed` | Company lookup, rendering or notification service resolution failed before dispatch. |
| `notification_provider_failed` | The native `createNotifications` call failed. |

Only stable status/code is recorded, never a raw exception, token or URL in `delivery_error`. Correct the cause and renew through Core when sending again: renewal rotates the secret/expiry and invalidates the previous link, even if it was delivered. Do not promise exactly-once email delivery or use a native template/data-only retry to reconstruct the transient content.

Delivery recording locks the Company and invitation and compares the token generation before updating status or incrementing attempts. A late provider result for an older rotated token cannot overwrite the current invitation's delivery state. If rotation overtakes delivery, the HTTP response is409 and withholds the stale private link; refresh the invitation before sharing it.

## Accept an invitation

The recipient follows the storefront link, signs into an existing native Customer or creates a native Customer in that same flow, then explicitly accepts. POST `/store/b2b/invitations/accept` `{token}` with native Customer authentication. Both token possession and the authenticated Customer's matching email are required; equal email alone never grants access. The Company must be active. The existing frozen Buyer validation extension/native hook runs before acceptance, without receiving or persisting the secret in workflow data. One transaction then consumes the invitation and creates/reactivates that specific Customer's Buyer. Concurrent acceptance allows only one success. No password or Admin invite workflow is used by Core.

Success: `{company,buyer}`. Unknown or rotated token:404; expired/revoked/consumed token:410; wrong Customer email or suspended Company:403. Never auto-replay acceptance on a network failure: re-read the Customer's company memberships. The storefront should strip the token query from its address bar immediately, use `no-referrer`, and never render it into page content or analytics.

Revoking a Buyer stores a cutoff: every invitation token issued before that revocation is refused, including after an Admin regrant. Rotating a link after revocation is an explicit new authorization. Delivery updates do not change token issue time. Company row locking serializes acceptance, suspension and Buyer revocation.

## Native identity claim for invited recipients

After native emailpass registration and authentication, POST `/store/b2b/invitations/claim` with **only `{token}`** and that native identity's bearer token. This route uses native `authenticate("customer",["bearer"],{allowUnregistered:true})`; it is never anonymous. Identity email comes from the stored native emailpass provider identity, never request JSON or an email claim in a JWT.

Claim requires a pending invitation, matching stored provider email and active Company. It creates a new native Customer ID for an unbound identity; it never reuses or merges a historical Guest by matching email. Existing Guest IDs, orders and other links remain intact. A previously bound account uses normal native login and explicit acceptance instead. Unsupported provider/binding conflicts require native account recovery or explicit reconciliation, not automatic email matching.

The claim body cannot set names or phone. The invited person owns their profile: the connected Manta and Forge pages collect their first/last name during registration, authenticate again after claim, and save those values through native `/store/customers/me`. Admin invitation forms collect only email and never overwrite an existing profile. Claim leaves the invitation pending and creates no Buyer or Company visibility. Explicit acceptance creates membership for the authenticated Customer. If a response is interrupted, try native login first and inspect that identity's own state before retrying; do not attach an unrelated Guest or replay acceptance blindly. Native Auth metadata binding and compensation preserve concurrent foreign bindings; native authentication and passwords remain Medusa-owned.

## Candidate verification

Focused unit tests cover token lifecycle, intake identity isolation and safe response projections. `tests/integration/admission.ts` runs through native services and real PostgreSQL in a fresh Factory database `/medusa_admission_test`, with `MANTA_ADMISSION_TEST=1` and `ADMISSION_RECEIPT` set. It covers pending/no access, duplicate admission, atomic approval/active applicant Buyer, explicit existing Company selection, disabled issuance/no acceptance URL, concurrent approval, approval rollback, concurrent one-time acceptance, wrong identity, revocation, expiry, rotation, suspension and rejection. That service test does not qualify HTTP middleware or Admin UI by itself. Replay the native Store/Admin and browser flows against candidate builds before release. This change is not published.

## Default merchant onboarding

The Company **Invite** and global **Invite** forms use the same invitation command for **every** recipient: new email, registered Customer, or Buyer of another Company. Registration status never grants Company access automatically.

`POST /admin/b2b/companies/:company_id/buyers` accepts exactly one of `{customer_id}` or `{email}`. A selected Customer ID resolves only the canonical invitation email; it does not authorize or create membership. `POST /admin/b2b/companies/:company_id/buyers/create` accepts **only `{email}`**; names and phone are refused. Both return `{mode:"invited",invitation,invitation_url,delivery}`. They create neither a Guest Customer nor an active Buyer, and never return a default `granted` branch. The recipient signs in or registers, provides their own profile and explicitly accepts the expiring link before Company visibility or access is granted.

All default additions require **Allow invitations** and a real acceptance page configured by `MANTA_INVITATION_ACCEPT_URL` (or legacy DB fallback). The CLI emits `http://localhost:8000/business-invitation` from the generated storefront origin; `--no-storefront` omits this value. Replace it with the connected production storefront URL when deploying. Missing configuration is a business error; Core never invents a URL or enables delivery. The private link stays in the issuance response/open drawer state, not routing history, logs or persistent browser storage. Pending email alone never associates a native Customer with a Company. Existing historical memberships remain unchanged.

Self-submitted Company application approval retains its recorded authenticated applicant and consent. The low-level `grantCompanyBuyerWorkflow` remains privileged for explicitly authorized backend integrations; it is not the default Member invitation path.

## Historical privileged access notification

Administrative `b2b.buyer.granted` events for a currently active registered native
Customer trigger Native Notification template **`b2b-company-member-added`** on
channel `email`. Its bounded payload is `{companyId,companyName,customerId,customerName}`.
No invitation token or acceptance URL is needed. A configured provider/template
may use its own real customer portal URL; Core omits that URL when none is known
rather than inventing a destination. Core supplies rendered React Email subject/HTML content to tell the customer that they have been added. On Cloud, use automatic Medusa Emails with the sender-domain prerequisites below. Outside Cloud, explicitly register a native provider such as `@mantajs/core/notification-resend`; Core itself does not register a transport. This privileged notice is not the default invitation receipt or a substitute for recipient consent. The same `enabled` automatic email delivery flag applies to this notice and remains off by default.

Native Notification is the durable delivery record, tagged `resource_type=b2b_buyer`,
`resource_id=<Buyer ID>` and `trigger_type=b2b.buyer.granted`. Its idempotency key
contains the actual grant event ID: an already active Add sends no duplicate notice,
while revoke/regrant is a new operation. Missing providers and delivery failures do
not revoke access. The UI distinguishes pending, sent, not sent, failed and unknown;
only native success is shown as sent. Raw provider errors and notification payloads
are never exposed by the Company notice projection. There is no global exactly-once
or inbox-delivery guarantee. Store invitation acceptance does not send this Admin
added notice a second time. Documentation and review fixtures must not send real SMTP.

## Admin members and invitation history

On a Company page, Buyers lists only persisted active Buyer memberships. A pending email invitation never creates a row there, even when its recipient already has a native account. An accepted historical invitation does not keep a revoked membership in the current member directory. Revocation removes access and the current member row, while invitation history and the native Customer remain preserved. Existing privileged or migrated access is not retrospectively relabelled as accepted consent.

The Invitations section on the Company page owns its Invite action and opens each invitation’s management drawer. The selected Company is fixed when inviting from its page; the global invitation form still permits choosing a Company. Closing a Company-origin detail returns to that Company. The drawer body scrolls independently of its header and footer.

**Email delivery** describes sending the email only. An invitation can be Accepted with email Not sent when its private link was shared manually. Sending an email never grants access; only explicit acceptance, or the separately consented self-application approval flow, does. Invitation and email-delivery columns therefore belong to invitations, not member tables. Buyer profiles keep real membership history and access status separately.

## Cloud and Resend deployment prerequisites

On [Medusa Cloud](https://docs.medusajs.com/cloud/emails), leave email providers unconfigured to use automatic Medusa Emails. Cloud accepts the rendered content; it is unavailable in local development. Without a verified sender domain, Cloud restricts recipients to organization members. On a Cloud plan that supports sender domains, configure and verify a sender domain for external recipients; documentation support is not proof of a deployed Cloud delivery.

Outside Cloud, optionally configure the native provider exported at `@mantajs/core/notification-resend` on `@medusajs/medusa/notification`, with id `manta-resend` and options `{channels:["email"],api_key:process.env.RESEND_API_KEY,from:process.env.RESEND_FROM_EMAIL}`. The CLI backend registers this provider only when both environment values are explicit; partial configuration fails at startup. Verify your Resend sender/domain and authorize a test recipient before sending. It uses the official Resend HTTPS API without requiring an extra SDK package and binds retries to the native notification ID. See the [official integration prerequisites](https://docs.medusajs.com/resources/integrations/guides/resend).

For Cloud external recipients, verify the sender domain and set `MANTA_EMAIL_FROM` to a permitted address on that domain (for example your application's sender address). Core passes it as native notification `from`; this variable never selects Resend. Without it, Cloud uses its default organization sender, with the organization-member recipient restriction. When using Resend, `RESEND_FROM_EMAIL` configures that provider's sender instead. No external address or sender is seeded by the generator.

Selecting Resend replaces Cloud automatic email for this application. Every other email notification sent through this provider must also supply `content.subject` and `content.html`; template/data-only notifications require their own renderer before dispatch.
