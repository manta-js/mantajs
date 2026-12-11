---
title: "Understand Manta"
lang: en
status: candidate-preview
---

# Understand Manta

Follow Camille and Noa through one company purchase to understand the difference between a customer account, a company and its buyers.

<a id="vocabulary"></a>
## Four identities with different jobs

| Term | Meaning |
| --- | --- |
| Customer (`Customer`) | The person’s native Medusa account. Medusa handles login and passwords. |
| Company (`Company`) | The organisation’s purchasing account, with its currency, addresses and shared purchases. |
| Buyer (`Buyer`) | The active or inactive membership linking one Customer to one Company. A Customer may belong to several companies. |
| User (`User`) | A native Medusa merchant identity used in Admin. Company membership does not create an Admin account. |

![A Customer can have Buyer memberships in several Companies; colleagues share one Company’s resources.](../../assets/core/identity-en.svg)

The person signs in; each Buyer membership authorises one company context. The company owns shared carts, addresses and orders. [Open full size](../../assets/core/identity-en.svg).

<a id="access"></a>
## From application to membership

Camille applies for Atelier Rivage while signed in. In review mode, the application remains pending without company access. The merchant opens **Companies → Access requests** and approves it: the Company is created or explicitly selected, and Camille’s Buyer membership becomes active. Camille can refresh the storefront and open its company workspace directly. Immediate mode activates the first membership during application, as described in [accounts and access](accounts-access.md).

Invitations bring additional colleagues into a company. An invited colleague signs in with the intended email and accepts the link to activate their membership. The merchant follows invitations issued by merchants and company members under **Buyers → Team invitations**.

<a id="equal-access"></a>
## Equal access in the company

All active Buyers of an active Company access its shared purchasing resources and can invite when issuance is enabled. The first member has no founder or administrator role. Core supplies no Buyer roles, department-only visibility, purchasing budgets or financial approval chain. Merchant admission review is separate from purchase approval.

<a id="an-example-from-first-cart-to-revocation"></a>
## One shared purchase

1. Camille selects Atelier Rivage and starts a cart. Every cart names exactly one company.
2. Noa is also an active buyer for Atelier Rivage. Noa opens the shared cart and places the order.
3. The order belongs to Atelier Rivage. Core records Camille as the cart creator and Noa as the person who placed the order.
4. The merchant revokes Camille’s membership. Future company requests are refused, including for resources Camille created. The order history remains.

<a id="personal-or-company-always-explicit"></a>
## Choose the purchasing context

In mixed commerce, Camille can switch between personal shopping and companies where Camille has active membership. A personal cart stays personal; a company cart stays with its company. Selecting a workspace does not transfer carts or orders. The server checks company access on each request, even with an existing valid login.

<a id="company-groups-an-audience-not-a-hierarchy"></a>
## Company groups and commercial audiences

A Company group gathers companies you want to target with the same price lists and promotions. It creates no hierarchy or access to another company’s purchases. Core supplies company and group context; Medusa calculates the prices. Being a Buyer grants access to the company, not an automatic discount.

[Follow pricing and purchasing](purchasing.md) · [Choose a commerce mode](commerce-modes.md)

