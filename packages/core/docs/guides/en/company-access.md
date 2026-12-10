# Admit a business to your shop

[Documentation](../../index.md) · [Identity model](understand-manta.md) · [Invitations](invite-colleagues.md)

The merchant chooses how **new company applications** become purchasing accounts. The default is review: a business submits its details and waits for the merchant before anyone can buy for it. Personal account creation and company admission remain separate decisions.

## Choose an admission policy

In **B2B → Invitations → Admission and invitation settings**, select **Company registration**. The technical setting is `registration_mode`.

| Policy | On submission | When the applicant gains company access |
| --- | --- | --- |
| Review requests, then invite (`review`, default) | A pending request; no Company and no Buyer yet. | After merchant approval and explicit invitation acceptance. |
| Immediate access (`immediate`) | A new Company, billing address, active Buyer for the signed-in Customer and approved admission trace. | Immediately after successful registration; no invitation for this first member. |
| By invitation only (`invitation_only`) | Self-service company intake is refused. | An authorized merchant/member invites to an existing Company and the recipient accepts. |

The current Admin dropdown labels `invitation_only` **Merchant invitations only**. This label refers to closing self-service company intake: active company Buyers can still invite colleagues when invitation issuance is enabled.

These policies control new intake. Switching to review does not revoke existing Buyers. Switching to immediate does not approve older pending requests; those retain their review-and-invitation journey. A company name, email domain or VAT number never automatically attaches someone to an existing Company.

**Allow new invitations and link rotation** is separate (`invitations_enabled`). Pausing issuance blocks new links and renewals. It does not cancel issued links or remove active members. Pending invitations can still be revoked; existing links must be revoked explicitly to stop them working.

The **Storefront acceptance URL** identifies the invitation page. Configure it before approving a request or issuing/renewing invitations. Use HTTPS in production; local loopback HTTP is supported. See [settings validation](../../admission.md).

![Default review separates approval from activation. Immediate and invitation-only modes have their own entry paths.](../../images/admission-en.svg)

![Admission policies in the real Admin. The open list shows the three choices; this is not a fourth commerce mode.](../../images/04-merchant-admission-options.png)

## Follow the default review journey

```mermaid
flowchart TD
  P[Person signs in or creates a Customer] --> R[Company application · pending]
  R --> M{Merchant decision}
  M -->|Reject with reason| X[Rejected request · no business access]
  M -->|Approve| C[Company + pending invitation]
  C --> A[Recipient signs in with invited email]
  A --> Y[Explicit acceptance · active Buyer]
```

The professional form collects a person's identity plus the business's legal name, country, billing address and optional VAT number. The request also carries the application's configured currency. The contact email is tied to the authenticated Customer. A pending request is not a hidden active Company. In mixed commerce, the Customer can shop personally while waiting.

The merchant reviews **Admission requests**. Approval creates the new Company or uses an existing Company explicitly chosen after identity checks. Rejection includes a reason: the applicant sees it and can submit corrected details. Repeating an unchanged pending request does not accelerate review.

Approval prepares access; acceptance activates it. If issuance is paused or the acceptance URL is missing, approval refuses before creating the Company or invitation; the request stays pending. Correct those settings and retry.

![The Carbon company application form collects legal name, optional VAT number and billing details. Password masked; synthetic data in the English test storefront.](../../images/01-business-registration.png)

## Create an account on the merchant's initiative

The merchant can create a Company directly, configure billing/currency and invite its first person. No pretend storefront application is needed. The Admin can also grant an existing Customer a Buyer membership through authorized membership controls; a direct grant is different from a pending invitation.

**Create buyer** may create a guest Customer contact without a login. Adding that contact does not create a password or deliver an invitation. Give them Store access using the [invitation and identity journey](invite-colleagues.md).

## Understand email delivery

An invitation is a business record with an acceptance link; sending an email is separate. Automatic delivery is **off by default**. Manual link handoff supports testing and merchants who deliver invitations themselves.

When enabled, Medusa Notifications uses your configured provider and the `manta-company-invitation` template. A provider failure does not roll back an approved application or granted membership. Inspect delivery status, then renew/retry the current invitation if needed. An accepted notification request is not proof of receipt by the customer.

The legacy technical field `enabled` controls automatic **email delivery**, not whether company access is globally enabled. [Exact settings and notification contract](../../admission.md).

## Configure commerce separately

Admission answers **how a new company joins**. Commerce mode answers **whether personal and/or company purchasing is offered**. B2B-only and mixed shops can each choose any admission policy. See [commerce modes](commerce-and-orders.md#choose-the-commerce-mode).

API payloads, response statuses and transaction/recovery boundaries: [admission reference](../../admission.md). These settings do not introduce buyer roles or purchase approval workflows.
