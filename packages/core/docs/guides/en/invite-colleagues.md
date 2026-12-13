# Invite colleagues and manage membership

[Documentation](../../index.md) · [Admission](company-access.md) · [Purchasing](commerce-and-orders.md)

Each colleague uses their own Customer login to join a shared Company. Every active Buyer of an active Company can invite under their [Company role](company-roles.md): Admin assigns either role; Employee invites only Employee. New and historical memberships default to Admin unless explicitly assigned otherwise.

## Invite a colleague from the storefront

1. Open the correct **business workspace**, then **Team**. Check the company name.
2. Enter the colleague's own email and select **Create invitation**. Issuance must be enabled by the merchant.
3. Copy the private link shown after creation and hand it only to that recipient, or use configured automatic delivery. Lists show recipient, state, expiry and delivery status, not a recoverable secret.
4. The recipient opens the link, signs in or creates their account with the invited email, then explicitly accepts.
5. Refresh Team: the recipient is an active member and can open the same workspace.

The merchant can issue invitations from **B2B → Invitations** or the Company’s **Invite** action after choosing the Company. All recipients, including registered Customers and Buyers of another Company, must explicitly accept. Admin supplies only email; the recipient sets their own name/profile. This also brings the first member into a merchant-created Company.

![An active member creates a colleague invitation from Team. The private link is masked; the invitation remains pending until acceptance.](../../images/06-company-team-invitation.png)

## Existing login, new login, or a previous guest purchase?

| Recipient's situation | What to do |
| --- | --- |
| Already has a Store account | Sign in and accept. Do not create a duplicate identity. |
| Never signed up | Create a native account from the invitation page, sign in and explicitly accept. Creating the login does not consume the invitation. |
| Has guest orders but no login | Register a distinct native account, set your own profile, then sign in and accept. Historical Guest IDs and orders remain untouched; equal email never merges identities. |
| Signed in with another email | Switch account; the authenticated Customer's email must match the invitation. |
| Ambiguous records or already registered identity | Use normal sign-in/password recovery or merchant reconciliation. Claim refuses ambiguous automatic linking. |

Medusa owns passwords and recovery. Core adds membership, not another password database. Invited identity claim supports the native single email/password provider; OAuth/multiple-provider linking needs application-specific integration. [Technical identity contract](../../admission.md).

## Renew, revoke and recover

An invitation lasts 72 hours by default; the API supports 1–168 hours. **Renew link** rotates its secret: the old link stops working. A pending invitation for the same recipient/company cannot be duplicated just to obtain another link. Renew it instead.

**Revoke** prevents a pending link from granting membership. Pausing issuance still allows listing and revoking pending invitations. A suspended Company cannot use storefront team controls; the merchant retains separate controls.

| Outcome | Recovery |
| --- | --- |
| Expired, revoked or replaced link | Request a fresh link from an authorized member or merchant. |
| Wrong authenticated email | Sign in as the invited recipient. |
| Company suspended | Ask the merchant to review its status; a different link cannot bypass suspension. |
| Acceptance response lost | Refresh memberships first. Acceptance may have committed; reopening a consumed link is not a second grant. |
| Account creation/claim interrupted | Try native login first, recover the bound Customer if created, then accept the pending invitation. |
| Email not delivered | Inspect delivery state. Failure does not erase the invitation; renew/retry its current generation. |

## Remove access without erasing history

To remove access, the merchant removes/revokes the person's **Buyer membership**. Revoking an accepted link does not remove its Buyer. Their Customer and other memberships remain separate; the company's purchase history stays with the Company.

Links issued before that Buyer's revocation cannot silently regrant access. To intentionally bring the person back, issue/renew an invitation after revocation and let the recipient accept it. Suspending the Company blocks all members instead of removing one person.

## Keep acceptance links private

Share only with the intended recipient. Do not put links in screenshots, public support tickets or analytics. Copy at issuance/renewal; list views deliberately hide the secret. Acceptance pages should exclude tokens from referrers/analytics and clear the visible URL after handling. Forwarding a link does not replace the authenticated-email match.

Pagination, status codes and identity-recovery limits: [admission and invitations](../../admission.md). Merchant User authentication is separate from Customer/Buyer membership; Core has no company-admin role to assign.
