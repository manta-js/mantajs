---
title: "Invite colleagues to your company"
lang: en
status: candidate-preview
---

# Invite colleagues to your company

Share a company workspace through an invitation that each colleague accepts with their own customer account. Every active buyer of an active company can invite.

<a id="before"></a>
## Before inviting

Select the company workspace in Carbon and open **Team**. You must be an active Buyer and the Company must be active. The merchant must enable invitation issuance and configure the storefront acceptance URL. There are no Buyer roles to choose.

<a id="invite"></a>
## Create and share an invitation

1. In **Invite a colleague**, enter the colleague’s email address and select **Create invitation**.
2. Copy the **Private invitation link** shown after creation and share it with that person. The invitation list shows its status, expiry and email-delivery state.
3. The recipient opens the link, signs in or creates an account using the invited email address, then selects **Accept invitation**.
4. Refresh **Team**. The recipient now has an active Buyer membership and can open the same company workspace.

Treat the link as private access information. It is shown after creation or renewal, not in later list responses. An email address alone never grants membership: the matching signed-in account must also possess and accept the invitation.

![An active Buyer has prepared a colleague’s invitation from the company Team page.](../../assets/core/06-company-team-invitation.png)

The private invitation link is masked in grey. Every active Buyer can invite when issuance is enabled. English interface in a synthetic test environment; private values are masked. [Open full size](../../assets/core/06-company-team-invitation.png).

<a id="native-identity"></a>
## Use the recipient’s native account

| Recipient’s situation | Action |
| --- | --- |
| Existing Store login | Sign in and accept with the invited email. |
| No account yet | Create a native account from the invitation page, sign in and explicitly accept. Account creation alone does not consume the invitation. |
| Previous guest purchases | The claim journey can attach native email/password login to a single matching guest Customer and preserve its orders. Then sign in and accept. |
| Ambiguous or already registered identity | Use normal login, password recovery or merchant reconciliation. Automatic linking refuses ambiguity. |

Medusa owns passwords and recovery. Guest claim supports a native single email/password identity; OAuth or multiple-provider linking requires application integration. Claiming a login alone creates no new Buyer.

<a id="delivery"></a>
## Understand link and email status

Invitations expire after 72 hours by default. Automatic email delivery is optional and disabled by default; the merchant configures its native Medusa notification provider and invitation template. A ready link can be copied even when emails are off. A delivery failure means the email failed, not that the Company or invitation disappeared.

<a id="renew"></a>
## Renew or revoke a link

Use **Renew link** for an expired invitation or a private link you no longer have. Renewal replaces the previous secret and expiry: share the newest link. Use **Revoke** to disable a pending invitation. If issuance is paused, new invitations and renewals are refused; active buyers of an active Company can still revoke pending invitations.

Once accepted, the invitation is consumed. Ask the merchant to change the Buyer membership when a colleague leaves. [Manage access](accounts-access.md#revoke).

<a id="recover"></a>
## Resolve an acceptance problem

- **Wrong account:** sign in with the invited email address. A different signed-in email is refused.
- **Expired, revoked or replaced link:** ask for a new link. Reusing an accepted invitation does not create another membership.
- **Company suspended or Buyer revoked:** ask the merchant to review access.
- **Acceptance response lost:** refresh your companies before accepting again. Avoid creating a second customer account.

