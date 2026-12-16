# Admit a business to your shop

[Documentation](../../index.md) · [Identity model](understand-manta.md) · [Invitations](invite-colleagues.md)

The merchant chooses how **new company applications** become purchasing accounts. The default is review: a business submits its details and waits for the merchant before anyone can buy for it. Personal account creation and company admission remain separate decisions.

## Choose an admission policy

In **Settings → Company access**, select **Company registration**. The technical setting is `registration_mode`.

| Policy | On submission | When the applicant gains company access |
| --- | --- | --- |
| Review requests (`review`, default) | A pending request; no Company and no Buyer yet. | Immediately after merchant approval. |
| Immediate access (`immediate`) | A new Company, billing address, active Buyer for the signed-in Customer and approved admission trace. | Immediately after successful registration; no invitation for this first member. |
| By invitation only (`invitation_only`) | Self-service company intake is refused. | A merchant or a Company Admin invites a colleague to an existing Company and the recipient accepts. |

The current Admin dropdown labels `invitation_only` **Merchant invitations only**. This label refers to closing self-service company intake: active Company Admins can still invite colleagues when invitation issuance is enabled.

These policies control new intake. Switching to review does not revoke existing Buyers. Switching to immediate does not approve older pending requests; those retain their merchant-review journey. A company name, email domain or VAT number never automatically attaches someone to an existing Company.

**Allow new invitations and link rotation** is separate (`invitations_enabled`). Pausing issuance blocks new links and renewals. It does not cancel issued links or remove active members. Pending invitations can still be revoked; existing links must be revoked explicitly to stop them working.

The backend **`MANTA_INVITATION_ACCEPT_URL`** identifies the connected `/business-invitation` page and appears read-only in Admin. The CLI emits its local storefront URL automatically and omits it with `--no-storefront`. Configure the real deployment URL before issuing/renewing invitations. Use HTTPS in production; local loopback HTTP is supported. See [settings validation](../../admission.md).

Default review activates the applicant when the merchant approves. Immediate and invitation-only modes keep their own entry paths.

![Admission policies in the real Admin. The open list shows the three choices; this is not a fourth commerce mode.](../../images/04-merchant-admission-options.png)

## Follow the default review journey

```mermaid
flowchart TD
  P[Person signs in or creates a Customer] --> R[Company application · pending]
  R --> M{Merchant decision}
  M -->|Reject with reason| X[Rejected request · no business access]
  M -->|Approve| C[Company + active applicant Buyer]
  C --> Y[Applicant opens company workspace]
```

The professional form collects a person's identity plus the business's legal name, country, billing address and optional VAT number. The request also carries the application's configured currency. The contact email is tied to the authenticated Customer. A pending request is not a hidden active Company. In mixed commerce, the Customer can shop personally while waiting.

The merchant reviews **Admission requests**. Approval creates the new Company or uses an existing Company explicitly chosen after identity checks. Rejection includes a reason: the applicant sees it and can submit corrected details. Repeating an unchanged pending request does not accelerate review.

The authenticated applicant consents by submitting the application. Approval activates that recorded applicant immediately. It needs no acceptance URL, invitation or notification, including when invitation issuance is paused. Explicit existing Company selection requires that Company to be active; contact email never selects the Customer to attach.

![The Carbon company application form collects legal name, optional VAT number and billing details. Password masked; synthetic data in the English test storefront.](../../images/01-business-registration.png)

## Create an account on the merchant's initiative

The merchant can create a Company directly, configure billing/currency and invite its first person. No pretend storefront application is needed. Every default Admin addition sends an invitation, including existing registered Customers and Buyers of other Companies. Selecting a Customer chooses only the invitation email; it grants no access.

**Invite buyer** collects only email and returns a pending invitation/private link. It creates no Customer or Buyer. The person signs in or registers, supplies their own first/last name and explicitly accepts before seeing the Company. Claim creates a new native identity without merging historical Guest contacts or orders by email. Follow the [invitation and identity journey](invite-colleagues.md).

## Understand email delivery

An invitation is a business record with an acceptance link; sending an email is separate. Automatic delivery is **off by default**. Manual link handoff supports testing and merchants who deliver invitations themselves.

When enabled, native Medusa Notifications sends Core-rendered React Email subject/HTML. On Medusa Cloud, leave email providers unconfigured for automatic Medusa Emails. Outside Cloud, opt into `@mantajs/core/notification-resend` explicitly; the generated backend registers it only with both `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. Core does not register a transport. Delivery failure leaves the invitation pending with its current manual link; it does not activate a Buyer. Self-application approval is a separate consented flow and sends no invitation. Correct configuration or delivery issues before renewing, which invalidates the old link. [Native content/data and failure codes](../../admission.md#native-email-notifications) describe the contract; an accepted notification request is not proof of customer receipt.

The legacy technical field `enabled` controls automatic **email delivery**, not whether company access is globally enabled. [Exact settings and notification contract](../../admission.md).

## Configure commerce separately

Admission answers **how a new company joins**. Commerce mode answers **whether personal and/or company purchasing is offered**. B2B-only and mixed shops can each choose any admission policy. See [commerce modes](commerce-and-orders.md#choose-the-commerce-mode).

API payloads, response statuses and transaction/recovery boundaries: [admission reference](../../admission.md). These settings do not introduce buyer roles or purchase approval workflows.

## Review buyers and memberships

The Buyers directory reuses native Customer identity columns with compact Company context and a Company count. Membership history and an exact accepted Customer association can identify the person; a pending invitation email never links an unrelated Customer or exposes the Company to them. Inactive memberships remain visible in their detail history. In mixed commerce the optional Personal account column shows native Registered/Guest (`Customer.has_account`); it is hidden in B2B-only mode and describes neither invitation nor membership status.

A Buyer detail keeps the native contact editor, a Companies table, the B2B orders in which that person participated, JSON and Metadata. Personal Customer addresses belong to the personal commerce view; shared company addresses stay in the Company profile.

The Company profile shows Company groups, its native Orders table, active members and invitations. Invitation state (pending, accepted, expired or revoked) is independent of native account registration. An invitation alone does not create an active Buyer or a Customer account. Invitations shows who issued the link and its delivery state.

Core owns the Commerce type and Company access settings pages in both Admins. Dashboard groups them under B2B above Developer; without Dashboard, they appear under Extensions. Existing personal sidebar customizations remain respected. Dashboard only arranges navigation and redirects its historical settings URL. Orders retain the native columns and order, with Company immediately before Customer; detail shows Company first and the transaction Buyer beneath it.
