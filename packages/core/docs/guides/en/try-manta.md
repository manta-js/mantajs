# Try company access in five minutes

[Documentation](../../index.md) · Next: [understand the model](understand-manta.md)

Use the customer storefront and merchant Admin to admit a business and activate its first member. The company workspace belongs to the business; its members use their own logins.

## Before you start

Start with **Manta already running**: Core 1.1 candidate, Carbon storefront and Admin connected to the same backend. Have merchant access and a test customer email ready. Use a disposable business such as **Atelier Rivage**, with separate customer and merchant browser sessions.

In **B2B → Invitations**, the merchant checks: **Review requests, then invite (default)**; new invitations enabled; **Storefront acceptance URL** pointing to this application's `/business-invitation` page. Leave automatic emails off for this local test and copy the private link yourself. Manual handoff does not need an email provider. If the acceptance URL is missing or invitations are paused, approval is refused and the request stays pending. [Settings explained](company-access.md#choose-an-admission-policy).

The five-minute target covers an already prepared application's access journey. Preparing a catalogue, payment provider or deployment is a separate task.

## 1. Customer: apply for the business

Open professional registration at `/business-access`. Enter the person's first name, last name, email and password, then the **company legal name**, country, billing address and VAT number if applicable. The application supplies its configured region currency. These are separate personal and company details.

Already registered? Sign in first and submit company details with that existing account; do not create a second identity. Submit once.

**Expected result:** a recorded, pending business request. The person has a native Medusa Customer account and can sign in. There is no active company membership yet. In a mixed shop, personal shopping remains available. In B2B-only, the person waits for business access.

![The customer sees that the company application is recorded and waiting for merchant review. Synthetic data, English test storefront.](../../images/02-request-awaiting-review.png)

## 2. Merchant: review the application

Open **B2B → Admission requests**, find Atelier Rivage and verify its legal/billing details. Choose **Approve and prepare invitation** on its pending request. For this test, create a new company. Linking to an existing company is a separate, explicit decision after checking the applicant's identity.

**Expected result:** an approved request, the company and a pending invitation for the applicant. **Approval alone does not activate a Buyer.** Copy the returned private acceptance link and hand it only to the test applicant. Lists do not reveal its secret again. If you lose it, renew the invitation and use the new link.

![The merchant reviews the application. This pending screen prepares an invitation on approval; it does not show active membership.](../../images/03-merchant-request-review.png)

## 3. Customer: accept the invitation

In the customer session, open that private link. Sign in with the invited email if asked, then explicitly accept. If another account is signed in, switch accounts first.

**Expected result:** Atelier Rivage becomes an available business workspace. Open it: catalogue, company account, team and addresses now use that company context. The applicant is an active Buyer. There is no founder role; every active member has the same company rights in Core.

![After acceptance, the authorized company appears in the workspace selector. This mixed shop also offers the personal account.](../../images/05-company-catalog.png)

## 4. Check the boundary

In a mixed shop, switch to **Personal account**: personal and company contexts remain distinct for the same person. In Admin, inspect Atelier Rivage's Buyers: the applicant is now active. An approved request before acceptance and an active Buyer after acceptance are different states.

Continue with [inviting a colleague](invite-colleagues.md#invite-a-colleague-from-the-storefront), or [place a company order](commerce-and-orders.md#place-and-follow-a-company-order) if catalogue, stock, shipping and payments are prepared.

## If the result differs

| You see | Next action |
| --- | --- |
| Registration unavailable | Check whether the merchant requires invitations only. |
| Approved request, no workspace | Open the invitation with the invited account and accept. Refresh memberships after a lost response. |
| Expired or replaced link | Ask for renewal; use only the newest link. |
| No invitation email | Delivery is off by default. Use manual handoff or configure native notification delivery. Approval does not prove delivery. |
| Company already exists | Ask the merchant to review the existing account; matching a name, VAT number or email does not automatically join it. |

Exact transitions and recovery cases: [admission reference](../../admission.md).
