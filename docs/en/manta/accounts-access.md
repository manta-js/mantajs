---
title: "Manage company accounts and access"
lang: en
status: candidate-preview
---

# Manage company accounts and access

Choose how professional customers join your store, review their requests and keep each company’s access up to date.

<a id="registration-policy"></a>
## Choose how new companies join

In **B2B → Invitations → Admission and invitation settings**, select **Company registration**. Registration controls new intake; it is separate from the storefront’s commerce mode.

| Registration mode | Customer experience |
| --- | --- |
| Review (default) | The professional form creates a pending request. Merchant approval prepares an invitation; the customer accepts before joining. |
| Immediate | A valid application creates a new Company, billing address and active Buyer in one transaction. No invitation is needed for this applicant. |
| Invitation-only | Public professional registration is refused. The merchant can create a Company and invite contacts, or an active buyer can invite colleagues. |

Changing modes affects new intake. It does not approve existing pending requests or remove existing Buyers. Immediate registration never joins an existing company automatically by matching its name, VAT number or email.

**Allow new invitations and link rotation** is a separate setting. Pausing issuance blocks new links and renewals; issued links remain valid until expiry or explicit revocation. Active memberships remain. Configure **Storefront acceptance URL** before approval or invitation issuance; use HTTPS in production.

![The merchant selects company registration policy in Admission and invitation settings.](../../assets/core/04-merchant-admission-options.png)

Review, immediate access and invitation-only are admission choices, separate from commerce mode. English interface in a synthetic test environment; private values are masked. [Open full size](../../assets/core/04-merchant-admission-options.png).

The current Admin dropdown calls invitation_only “Merchant invitations only”. This closes self-service company intake; active company Buyers can still invite colleagues when invitation issuance is enabled.

<a id="professional-form"></a>
## The professional application form

Carbon collects the person’s login/contact details and the company’s legal and billing details in the same journey. The application supplies currency from its region configuration. A pending submission creates no active company membership.

![Camille enters Atelier Rivage’s legal and billing details in Carbon’s professional registration form.](../../assets/core/01-business-registration.png)

The real form keeps personal and company details separate. The password is masked. English interface in a synthetic test environment; private values are masked. [Open full size](../../assets/core/01-business-registration.png).

<a id="review"></a>
## Review a professional application

![Review admission: pending application, merchant approval, invitation and explicit acceptance before active membership.](../../assets/core/admission-en.svg)

Approval prepares the company and invitation. Acceptance with the invited account activates membership. [Open full size](../../assets/core/admission-en.svg).

1. Open **Admission requests** in the Admin and select the request. Check the legal identity, contact and billing details.
2. Approve to create the Company, or explicitly select an existing Company after checking that it is the right legal entity. Approval prepares the first contact’s invitation.
3. Share the private invitation link through the intended channel. The recipient signs in with the invited email and accepts.
4. To refuse, reject with a reason. The customer can read that reason and submit a corrected request.

Before approving, enable invitation issuance and configure the storefront acceptance URL. Email delivery can remain off if you copy links manually. A failed email does not erase the approved Company or invitation; check its delivery state and renew when needed.

<a id="existing-company"></a>
## Add access to an existing company

The merchant can create a company directly in **Companies**, complete its details and invite contacts without creating an artificial admission request. Existing buyers can use **Team** in Carbon to invite their colleagues. [Follow the invitation walkthrough](invitations.md).

The merchant can also grant an existing Customer a Buyer membership through authorised Admin controls. **Create buyer** may create a guest Customer contact without a login; that action creates no password and sends no invitation. Use the invitation journey to give that person Store access.

<a id="revoke"></a>
## Suspend or revoke access

Revoke the Buyer membership in the Admin to remove one person’s access to that company. Suspend the Company to block its buyers’ company Store access together. Both controls keep the purchasing history. The person’s native Customer account and other company memberships remain separate.

Revoking a pending invitation blocks that link. Removing an accepted member requires Buyer access controls. Old invitations issued before a Buyer revocation cannot restore access: a renewed link after revocation is an explicit new authorisation.

