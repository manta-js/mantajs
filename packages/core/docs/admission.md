# Company admission and employee invitations

This candidate adds reviewed Company onboarding to Core. Native Medusa still owns Customer authentication, login and passwords. The storefront may create the native Customer inside its professional application form; it must not make the user register as a personal shopper first. In a mixed shop that same Customer can buy personally while a Company request is pending. A pending request never creates a Company or an active Buyer, and never grants Company catalogue or prices.

## Migration and compatibility

Run the normal native Medusa migrations for Core. Migration20261209090000 adds admission requests, employee invitations and singleton admission settings. Migration20261209160000 adds registration modes, the issuance switch, invitation token issue times and Buyer revocation timestamps. Existing active Buyer rights are preserved. Previously inactive Buyers receive the migration time as their revocation cutoff, including inactive Buyers without invitations. Existing pending invitation tokens for these Buyers no longer authorize access; the merchant must rotate or issue a link after the upgrade to explicitly reauthorize them. Historical `updated_at` is not treated as a revocation timestamp. Keep a database backup. Rollback refuses to erase admission/invitation history; export and explicitly migrate records first.

**Behavior change:** POST `/store/b2b/me/companies` accepts its historical input and follows the same server policy as the admission API: **202 `{admission_request}`** in review, **201 `{admission_request,company,buyer}`** in immediate mode, and **403** in invitation-only mode. Both Store adapters reuse the registration workflow's existing frozen extension/native validation hooks. Trusted direct backend calls remain privileged; the generic HTTP workflow runner rejects policy workflows.

GET `/store/b2b/admission-settings` is an anonymous bootstrap endpoint (normal publishable key still applies), exposing only `{admission_settings:{registration_mode,invitations_enabled}}`. It never exposes delivery settings, acceptance URLs or credentials.

| Setting | Default | Meaning |
| --- | --- | --- |
| `registration_mode` | `review` | `review`, `immediate`, or `invitation_only`. |
| `invitations_enabled` | `true` | New invitation issuance and rotation only. Existing links remain valid until expiry or explicit revocation. |
| `enabled` | `false` | Legacy field: automatic email delivery only. A merchant can copy a link with emails disabled. |
| `accept_url` | `null` | Full storefront acceptance URL; required before approval, issuance or retry. |

Review requests can remain pending while invitations are disabled or URL setup is incomplete. Approval refuses before Company/invitation mutation until the merchant restores an operable invitation path. Reject and revoke remain available. Immediate mode creates a new Company, billing, the signed-in Customer's Buyer and an approved admission trace in one transaction, without an invitation. It never joins an existing Company by VAT, name or email. Duplicate admitted fingerprints require explicit merchant handling.

Mode changes affect new intake only. Existing Buyers, pending requests, and previously issued links are preserved; changing to immediate never approves old pending requests automatically. Historical approval still prepares an invitation even after a mode change, and refuses while issuance is paused.

Core supplies a standalone native Admin page at `/settings/company-commerce` for the persisted `mixed` / `b2b_only` commerce mode. It uses the existing `/admin/b2b/settings/commerce` API and links to `/b2b/invitations` for company registration and invitation settings. Dashboard is optional.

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

Core supplies native Admin pages **Admission requests** and **Invitations** even without Dashboard. A global authenticated User and native `b2b_company` read/update permissions are required. Company-scoped delegated Users cannot use these APIs.

Read `/admin/b2b/admission-requests` and `/:id`. POST `/:id/approve` with `{}` to create Company+billing, or `{company_id}` to explicitly reuse an existing Company after checking its legal identity. Approval prepares the first contact's pending invitation; it does not activate a Buyer. If a matching earlier request was approved, explicitly select the existing Company instead of silently creating another. POST `/:id/reject` with `{reason}` to refuse a pending request. A processed request cannot be approved/rejected again.

A merchant can also create a Company using the normal Company Admin interface and invite employees without an artificial application. GET/POST `/admin/b2b/companies/:company_id/invitations`; POST `{email,expires_in_hours?}` (default72, maximum168 hours). The native Customer is not looked up or linked by email at this stage. Duplicate live invitations are refused; use the existing invitation's retry or revoke action. Lists expose delivery state and expiry, never a secret token or its hash.

The create/approve/retry response includes a private `token` and a configured `invitation_url`. Handle these as credentials, and never put them in analytics, console logs or a shared report. POST `/admin/b2b/invitations/:id/retry` rotates the secret and expiry, invalidating the old link; delivery failures remain visible. POST `/:id/revoke` disables a pending invitation. Revoking an accepted invitation is refused: use the existing Buyer access controls to revoke an active membership.

## Company team in the storefront

Every active Buyer of an active Company can view its team and invite more people to that same Company. There are no Buyer roles or financial approval permissions in this API. Native Customer session/bearer authentication and the normal publishable key apply. Inactive Buyers, suspended Companies and memberships in another Company cannot use these routes. Responses use `Cache-Control: private, no-store`.

| Method | Route suffix under `/store/b2b/companies/:company_id` | Result |
| --- | --- | --- |
| GET | `/members` | `{members,count,limit,offset}` |
| GET | `/invitations` | `{invitations,count,limit,offset}` |
| POST | `/invitations` | 201 `{invitation,token,invitation_url}` |
| POST | `/invitations/:invitation_id/retry` | `{invitation,token,invitation_url}` |
| POST | `/invitations/:invitation_id/revoke` | `{invitation}` |

Both lists accept `limit` (1–100, default20) and `offset` (non-negative, default0). Members include active and inactive Buyers with `{id,company_id,customer_id,active,created_at,updated_at,customer}`. The native Customer projection is `{id,email,first_name,last_name}` or null if unavailable. Member ordering is `created_at ASC,id ASC`; invitations use `created_at DESC,id ASC`.

Invitation DTOs contain only `{id,company_id,email,status,expires_at,accepted_at,created_at,updated_at,delivery_status,delivery_attempts}`. Expired pending invitations display status `expired`. Lists and revoke never expose token hashes, secret tokens, links, metadata or internal actor identifiers. A missing or foreign invitation ID returns404 after Company membership authorization.

Creation accepts only `{email,expires_in_hours?}` (default72, 1–168 hours); retry and revoke accept `{}`. Unknown fields, including roles and target Company overrides, are refused. Creation and retry reuse the merchant invitation lifecycle and configured notification provider, including issuance settings, duplicate refusal, token rotation, expiry and delivery status. When issuance is paused, new invitations and retry are refused; active members can still revoke a pending invitation. An inactive Company cannot use any of these Store team routes, including revoke; the merchant retains its separate revocation controls.

Store mutations recheck the authenticated Customer's active Buyer inside their transaction after acquiring the Company row lock used by Buyer revocation. A revocation that commits before that lock is acquired prevents issue, retry and revoke even when an earlier HTTP membership check succeeded. Merchant Admin methods retain their separate authorization and revocation behavior.

Only creation and retry intentionally return the fresh private token and acceptance link. Present the link in a deliberate copy/share action and never put it in analytics, console logs or shared reports. Recipients use the same native identity claim and explicit acceptance flow described below. An accepted invitation cannot be revoked to remove its Buyer; membership removal remains a merchant operation.

## Native email notifications

GET/POST `/admin/b2b/admission-settings` manages `{registration_mode,invitations_enabled,enabled,accept_url}`. Legacy writes containing only `{enabled,accept_url}` preserve the existing mode and issuance policy. Email delivery is **disabled** by default. Configure the full storefront acceptance URL, for example `https://shop.example/fr/business/invitations/accept`; HTTP is accepted only for local loopback review. Query, fragment and URL credentials are refused in the configured base URL. Enabling requires this URL.

Core uses native `Modules.NOTIFICATION.createNotifications`, **channel `email`**, template **`manta-company-invitation`**, with `to`, rendered `content:{subject,html}` and data `{invitation_id,company_id,invitation_url,expires_at}`. The built-in invitation email escapes merchant content, validates the acceptance URL, and uses the Company name and invitation expiry. Rendering does not change Buyer creation, token issuance or explicit acceptance. The application/provider owns email transport; Core does not install a second SMTP service.

On [Medusa Cloud](https://docs.medusajs.com/cloud/emails), leave email providers unconfigured to use automatic Medusa Emails. Cloud accepts the rendered content; it is unavailable in local development. Without a verified sender domain, Cloud restricts recipients to organization members. Configure and verify a sender domain for external recipients; documentation support is not proof of a deployed Cloud delivery.

Outside Cloud, optionally configure the native provider exported at `@mantajs/core/notification-resend` on `@medusajs/medusa/notification`, with id `manta-resend` and options `{channels:["email"],api_key:process.env.RESEND_API_KEY,from:process.env.RESEND_FROM_EMAIL}`. The CLI backend registers this provider only when both environment values are explicit; partial configuration fails at startup. Verify your Resend sender/domain and authorize a test recipient before sending. It uses the official Resend HTTPS API without requiring an extra SDK package and binds retries to the native notification ID. See the [official integration prerequisites](https://docs.medusajs.com/resources/integrations/guides/resend).

Enable delivery in admission settings only after the provider and acceptance URL are configured. For disposable integration recipes, use a real native local capture provider that stores the rendered input; capture does not prove external SMTP delivery. Keep delivery disabled in fixtures without such a provider. No external email is sent by source tests.

Admission commits before notification delivery. `not_sent/notifications_disabled` means the merchant must copy a configured link or enable and retry; it is not an email success. Provider failure is reported as `failed/notification_provider_failed` and does not erase the approved Company or invitation. Native Notification records retain delivery data; restrict their Admin access and retention as credential-bearing data. Do not promise exactly-once email delivery. Each retry invalidates previous tokens, including previously delivered links.

Delivery recording locks the Company and invitation and compares the token generation before updating status or incrementing attempts. A late provider result for an older rotated token cannot overwrite the current invitation's delivery state. If rotation overtakes delivery, the HTTP response is409 and withholds the stale private link; refresh the invitation before sharing it.

## Employee acceptance

The recipient follows the storefront link, signs into an existing native Customer or creates a native Customer in that same flow, then explicitly accepts. POST `/store/b2b/invitations/accept` `{token}` with native Customer authentication. Both token possession and the authenticated Customer's matching email are required; equal email alone never grants access. The Company must be active. The existing frozen Buyer validation extension/native hook runs before acceptance, without receiving or persisting the secret in workflow data. One transaction then consumes the invitation and creates/reactivates that specific Customer's Buyer. Concurrent acceptance allows only one success. No password or Admin invite workflow is used by Core.

Success: `{company,buyer}`. Unknown or rotated token:404; expired/revoked/consumed token:410; wrong Customer email or suspended Company:403. Never auto-replay acceptance on a network failure: re-read the Customer's company memberships. The storefront should strip the token query from its address bar immediately, use `no-referrer`, and never render it into page content or analytics.

Revoking a Buyer stores a cutoff: every invitation token issued before that revocation is refused, including after an Admin regrant. Rotating a link after revocation is an explicit new authorization. Delivery updates do not change token issue time. Company row locking serializes acceptance, suspension and Buyer revocation.

## Native identity claim for invited recipients

A merchant-created Customer may have `has_account=false`; blindly calling native Store customer creation during signup can create a second Customer. After native emailpass registration and authentication, POST `/store/b2b/invitations/claim` with `{token}` and that native identity's bearer token. This route uses native `authenticate("customer",["bearer"],{allowUnregistered:true})`; it is never anonymous. Identity email comes from the stored native emailpass provider identity, never request JSON or an email claim in a JWT.

The claim requires the pending invitation secret, matching stored provider email and active Company. It supports a single native emailpass provider identity. Multiple providers or other providers require the application's native account linking flow; Core does not implement OAuth or passwords. A Customer already holding an account, ambiguous duplicate Customers, or a foreign authentication binding cause a conflict requiring existing-account login or merchant reconciliation.

A unique guest Customer is reused through the native Customer service with explicit `has_account` compensation. Native Auth metadata is bound in a locked native repository transaction; compensation removes only the binding owned by this claim and preserves concurrent bindings and other metadata. If no Customer exists, the native `createCustomerAccountWorkflow` creates the account and invokes its normal creation hooks, inside an ownership-aware parent step. Guest identity linking is a separate operation and does not invoke the native new-account validation hook. Auth/email locks, pre/post checks and compensation protect the Core claim paths. These are separate module operations with compensation, not one database transaction; unrelated native or application workflows retain their own concurrency contracts. The Medusa 2.23.1 adapter uses explicitly tagged native transaction contexts and replaces the managed metadata map before ownership cleanup, preserving native workflow proxy and JSON merge semantics. Response: `{customer:{id,email},claimed:true}`. The invitation remains pending and no Buyer is created or reactivated. Existing merchant-granted memberships are preserved and become usable after native login; claim does not revoke or defer those prior grants. Log in again natively to obtain a bound Customer token, then explicitly accept through the normal acceptance endpoint. After an interrupted response, retry native login first: if the identity is already bound, reuse that Customer and the still-pending invitation instead of creating another account. A claim never grants an additional membership or bypasses native verification requirements.

## Candidate verification

Focused unit tests cover token lifecycle, intake identity isolation and safe response projections. `tests/integration/admission.ts` runs through native services and real PostgreSQL in a fresh Factory database `/medusa_admission_test`, with `MANTA_ADMISSION_TEST=1` and `ADMISSION_RECEIPT` set. It covers pending/no access, duplicate admission, approval/no Buyer, concurrent one-time acceptance, wrong identity, revocation, expiry, rotation, suspension and rejection. That service test does not qualify HTTP middleware or Admin UI by itself. Replay the native Store/Admin and browser flows against candidate builds before release. This change is not published.

For Cloud external recipients, verify the sender domain and set `MANTA_EMAIL_FROM` to a permitted address on that domain (for example your application's sender address). Core passes it as native notification `from`; this variable never selects Resend. Without it, Cloud uses its default organization sender, with the organization-member recipient restriction. When using Resend, `RESEND_FROM_EMAIL` configures that provider's sender instead. No external address or sender is seeded by the generator.

Selecting Resend replaces Cloud automatic email for this application. Every other email notification sent through this provider must also supply `content.subject` and `content.html`; template/data-only notifications require their own renderer before dispatch.
