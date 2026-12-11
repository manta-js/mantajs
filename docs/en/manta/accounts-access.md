---
title: "Manage company accounts and access"
lang: en
status: candidate-preview
---

# Manage company accounts and access

Choose how professional customers join your store, review their requests and keep each company’s access up to date.

<a id="registration-policy"></a>
## Choose how new companies join

In **Settings → Company access**, select **Company registration**. Registration controls new intake; it is separate from the storefront’s commerce mode.

| Registration mode | Customer experience |
| --- | --- |
| Review (default) | The professional form creates a pending request. Merchant approval creates or selects the Company and activates the applicant’s Buyer membership directly. |
| Immediate | A valid application creates a new Company, billing address and active Buyer in one transaction. No invitation is needed for this applicant. |
| Invitation-only | Public professional registration is refused. The merchant can create a Company and invite contacts, or an active buyer can invite colleagues. |

Changing modes affects new intake. It does not approve existing pending requests or remove existing Buyers. Immediate registration never joins an existing company automatically by matching its name, VAT number or email.

**Allow new invitations and link rotation** is a separate setting. Pausing issuance blocks new links and renewals; issued links remain valid until expiry or explicit revocation. Active memberships remain. Configure **Storefront acceptance URL** before invitation issuance; use HTTPS in production. Approving an access request works independently of these invitation settings and email delivery.

![Historical view of company registration choices in Admission and invitation settings.](../../assets/core/04-merchant-admission-options.png)

Historical screenshot: the current review choice is **Review access requests, then grant access (default)**. Review, immediate access and invitation-only remain separate from commerce mode. English interface in a synthetic test environment; private values are masked. [Open full size](../../assets/core/04-merchant-admission-options.png).

The current Admin dropdown calls invitation_only “Merchant invitations only”. This closes self-service company intake; active company Buyers can still invite colleagues when invitation issuance is enabled.

<a id="professional-form"></a>
## The professional application form

Manta collects the person’s login/contact details and the company’s legal and billing details in the same journey. The application supplies currency from its region configuration. A pending submission creates no active company membership.

![Camille enters Atelier Rivage’s legal and billing details in Manta’s professional registration form.](../../assets/core/01-business-registration.png)

The real form keeps personal and company details separate. The password is masked. English interface in a synthetic test environment; private values are masked. [Open full size](../../assets/core/01-business-registration.png).

<a id="review"></a>
## Review a professional application

![Review admission: application, merchant approval, Company and active Buyer, then the company workspace.](../../assets/core/admission-en.svg)

Approval gives the signed-in applicant company access directly. [Open full size](../../assets/core/admission-en.svg).

1. Open **Companies → Access requests** in the Admin and select the request. Check the legal identity, contact and billing details.
2. Select **Approve and grant access** to create the Company, or explicitly select an existing Company after checking that it is the right legal entity. Approval creates or reactivates the recorded applicant’s Buyer membership.
3. In the applicant’s customer session, refresh the workspace selector and open the company. No invitation or second acceptance step is needed for this applicant.
4. To refuse, reject with a reason. The customer can read that reason and submit a corrected request.

Approval preserves the native Customer account and login. A pending request grants no company access; a rejected request remains visible with its reason. Invitations remain the separate path for adding colleagues.

<a id="existing-company"></a>
## Add access to an existing company

The merchant can create a company directly in **Companies**, complete its details and invite contacts without creating an artificial admission request. Existing buyers can use **Team** in Manta to invite their colleagues. [Follow the invitation walkthrough](invitations.md).

In **Buyers → Team invitations**, select a company to monitor invitations issued by the merchant or its company members. Each row shows the issuer’s current native name and email when available, its invitation state, expiry, acceptance date and delivery state. Unavailable or ambiguous issuers display **Unknown issuer**. Retry rotates a pending or expired link; revoke blocks a pending link. Delivery failure does not undo a membership already granted by access-request approval.

The merchant can also grant an existing Customer a Buyer membership through authorised Admin controls. **Create buyer** may create a guest Customer contact without a login; that action creates no password and sends no invitation. Use the invitation journey to give that person Store access.

<a id="revoke"></a>
## Suspend or revoke access

Revoke the Buyer membership in the Admin to remove one person’s access to that company. Suspend the Company to block its buyers’ company Store access together. Both controls keep the purchasing history. The person’s native Customer account and other company memberships remain separate.

Revoking a pending invitation blocks that link. Removing an accepted member requires Buyer access controls. Old invitations issued before a Buyer revocation cannot restore access: a renewed link after revocation is an explicit new authorisation.


## Review buyers and memberships

The Buyers directory reuses the native Customer table: Email, Name, Account and First seen, with compact Company context (the first active company and a +N count). It lists people with at least one active Buyer membership. Inactive memberships remain visible in their detail history. The native Account label is Registered or Guest; it describes Customer.has_account, not an invitation or a Company role.

A Buyer detail keeps the native contact editor, a Companies table, the B2B orders in which that person participated, JSON and Metadata. Personal Customer addresses belong to the personal commerce view; shared company addresses stay in the Company profile.

The Company profile shows Company groups, its native Orders table, active members and invitations. Invitation state (pending, accepted, expired or revoked) is independent of native account registration. An invitation alone does not create an active Buyer or a Customer account. Team invitations shows who issued the link and its delivery state.

Core owns Settings → Commerce and Settings → Company access in both Admins. Dashboard only arranges navigation and redirects its historical settings URL. Orders retain the native columns and order, with Company immediately before Customer; detail shows Company first and the transaction contact beneath it.
