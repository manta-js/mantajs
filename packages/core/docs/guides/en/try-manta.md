# Try company access in five minutes

[Documentation](../../index.md) · Next: [understand the model](understand-manta.md)

Use the customer storefront and merchant Admin to admit a business and activate its first member. The company workspace belongs to the business; its members use their own logins.

## Before you start

Start with **Manta already running**: Core 1.1 candidate, Carbon storefront and Admin connected to the same backend. Have merchant access and a test customer email ready. Use a disposable business such as **Atelier Rivage**, with separate customer and merchant browser sessions.

In **Settings → Company access**, the merchant selects **Review requests (default)**. Approval activates the applicant without any invitation, acceptance URL or email provider. Invitation settings apply when inviting additional people. [Settings explained](company-access.md#choose-an-admission-policy).

The five-minute target covers an already prepared application's access journey. Preparing a catalogue, payment provider or deployment is a separate task.

## 1. Customer: apply for the business

Open professional registration at `/business-access`. Enter the person's first name, last name, email and password, then the **company legal name**, country, billing address and VAT number if applicable. The application supplies its configured region currency. These are separate personal and company details.

Already registered? Sign in first and submit company details with that existing account; do not create a second identity. Submit once.

**Expected result:** a recorded, pending business request. The person has a native Medusa Customer account and can sign in. There is no active company membership yet. In a mixed shop, personal shopping remains available. In B2B-only, the person waits for business access.

![The customer sees that the company application is recorded and waiting for merchant review. Synthetic data, English test storefront.](../../images/02-request-awaiting-review.png)

## 2. Merchant: review the application

Open **B2B → Admission requests**, find Atelier Rivage and verify its legal/billing details. Choose **Approve and activate access** on its pending request. For this test, create a new company. Linking to an existing company is a separate, explicit decision after checking the applicant's identity.

**Expected result:** an approved request, the company and an active Buyer for the authenticated applicant. No invitation or acceptance link is created.

The merchant review activates the applicant after checking the application.

## 3. Customer: open the company workspace

Return to the applicant's customer session and refresh company memberships. Sign in with the account used to submit the application if needed.

**Expected result:** Atelier Rivage becomes an available business workspace. Open it: catalogue, company account, team and addresses now use that company context. The applicant is an active Buyer. There is no founder role; every active member has the same company rights in Core.

![After approval, the authorized company appears in the workspace selector. This mixed shop also offers the personal account.](../../images/05-company-catalog.png)

## 4. Check the boundary

In a mixed shop, switch to **Personal account**: personal and company contexts remain distinct for the same person. In Admin, inspect Atelier Rivage's Buyers: the applicant is now active. The approved request and active Buyer are committed together.

Continue with [inviting a colleague](invite-colleagues.md#invite-a-colleague-from-the-storefront), or [place a company order](commerce-and-orders.md#place-and-follow-a-company-order) if catalogue, stock, shipping and payments are prepared.

## If the result differs

| You see | Next action |
| --- | --- |
| Registration unavailable | Check whether the merchant requires invitations only. |
| Approved request, no workspace | Sign in as the applicant and refresh company memberships after a lost response. |
| No invitation email | Application approval creates active access directly. Invitations and their emails are separate. |
| Company already exists | Ask the merchant to review the existing account; matching a name, VAT number or email does not automatically join it. |

Exact transitions and recovery cases: [admission reference](../../admission.md).
