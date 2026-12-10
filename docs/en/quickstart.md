---
title: "Try Manta"
lang: en
status: candidate-preview
---

# Try Manta

Follow a first company purchase on a prepared candidate installation. Allow about five minutes once the application and test accounts are ready.

<a id="availability"></a>
## Prepare your trial

The project creator is not published on npm yet. The candidate pairs Core 1.1.0 and Dashboard 1.0.5 with the Manta storefront. Request a prepared B2B or mixed installation from the maintainer: storefront URL, Admin URL, synthetic customer and merchant credentials, test catalogue and test payment method. Use only its test data. There is no public demo or production setup promised by this guide.

If you already have this installation, open its storefront and Admin in separate browser sessions. To integrate the published packages into an existing Medusa project instead, use [Core installation](core/installation.md) and [Dashboard installation](dashboard/installation.md). Those references describe the published versions, not this application candidate.

<a id="account"></a>
## 1. Sign in and request a company

Create a customer account or sign in with the supplied customer. Authentication uses native Medusa Customer identity. Request a company using synthetic details such as Atelier Rivage. With the default review admission policy, the request remains pending until the merchant accepts it. A signed in Customer is not automatically an authorised company Buyer.

![Carbon confirms the company application is awaiting merchant review.](../assets/core/02-request-awaiting-review.png)

The request is recorded; company access is still pending. English interface in a synthetic test environment; private values are masked. [Open full size](../assets/core/02-request-awaiting-review.png).

<a id="review"></a>
## 2. Admit the company in the Admin

Sign in to the Admin with the merchant User account. Find the pending company request and approve it. Approval prepares the company and invitation. In the customer session, open that invitation, authenticate with its intended email and accept it to activate Buyer membership. Refresh the company workspace: the admitted company and its active Buyer can now purchase. If the installation uses immediate, admission is immediate; invitation_only requires an invitation. Read [accounts and access](manta/accounts-access.md) for these policies.

![Merchant view of Atelier Rivage’s admission request in the native Medusa Admin.](../assets/core/03-merchant-request-review.png)

The merchant checks the application before approval and invitation preparation. English interface in a synthetic test environment; private values are masked. [Open full size](../assets/core/03-merchant-request-review.png).

<a id="invite"></a>
## 3. Invite a colleague

From the company workspace, invite a second synthetic customer using an inbox controlled by the trial operator. Every active Buyer can invite; this does not depend on a company administrator role. Open the invitation in a separate customer session, authenticate with its intended email and accept. The colleague joins the same company. If trial email is unavailable, ask the maintainer to supply the invitation through the test environment.

<a id="4-first-company-order"></a>
## 4. Choose the company and order

Following an older bookmark for the published packages? Use the [preserved first company order recipe](quickstart/published-packages.md#4-first-company-order). The steps below use the prepared application candidate.

Choose Atelier Rivage in the workspace selector, open the catalogue and add an available product to its company cart. Verify the company, quantity, delivery address and price before using the supplied test payment method. The resulting order is a native Medusa Order linked to the company; confirm it in the storefront and Admin. Company carts and orders are shared with authorised colleagues.

In mixed mode, switch back to personal shopping and verify its separate cart. In B2B mode, the personal area offers profile and company access, without a personal purchasing journey. An unapproved or revoked Buyer must not regain company purchasing through a saved link. If checkout fails, verify admission, the selected company, stock and test payment configuration before retrying.

![Atelier Rivage’s company catalogue with the workspace selector open.](../assets/core/05-company-catalog.png)

Camille can open two authorised company workspaces or return to the personal account. English interface in a synthetic test environment; private values are masked. [Open full size](../assets/core/05-company-catalog.png).

<a id="next"></a>
## Understand and develop

Continue with [Manta concepts](manta/concepts.md), [invitations](manta/invitations.md), [purchasing](manta/purchasing.md) and [application development](manta/development.md). Keep the test order identifier when asking the maintainer for help; clean up synthetic accounts and orders according to the trial environment procedure.

[Published package quickstart](quickstart/published-packages.md) preserves the complete manual setup and first company order recipe.
