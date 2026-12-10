---
title: "Understand commerce modes"
lang: en
status: candidate-preview
---

# Understand commerce modes

Manta can present personal shopping, company purchasing or both. Choose the customer experience separately from the policy for new company applications.

<a id="profiles"></a>
## Three storefront experiences

| Experience | What the customer can do |
| --- | --- |
| Personal (B2C) | Use the native personal catalogue, cart and checkout. Manta’s B2C profile does not expose a company workspace. |
| Mixed B2C/B2B | Shop personally or select an authorised company workspace. A pending professional request leaves personal shopping available. |
| Company-only (B2B) | Sign in and obtain active company membership before buying for a company. The personal profile remains reachable; personal purchasing is unavailable. |

![B2C, mixed and B2B storefront experiences use distinct personal and company purchasing contexts.](../../assets/core/commerce-en.svg)

Storefront presentation, backend commerce policy and company membership serve different purposes. [Open full size](../../assets/core/commerce-en.svg).

<a id="settings"></a>
## Where the policies live

The supplied Manta deployment chooses its storefront profile. In the Admin, Core’s **Settings → Company commerce** page persists the backend commerce mode: `mixed` or `b2b_only`. This setting controls Store access and informs Admin presentation. Dashboard is optional. Your application operator aligns the storefront profile with the backend policy.

The three Manta profiles are not three values of the Core commerce setting. B2C is a storefront profile; Core’s persisted policy has two values. Changing navigation alone cannot grant company access.

<a id="admission"></a>
## Choose registration separately

Registration is `review`, `immediate` or `invitation_only`, configured in **Invitations**. For example, a mixed shop can accept personal orders immediately while reviewing professional applications. A B2B portal can require invitations without changing who already belongs to its companies.

[Manage company registration and access](accounts-access.md)

<a id="server-policy"></a>
## Backend policy and history

In B2B-only mode, Core enforces personal-shopping restrictions on the server as well as in storefront navigation. Authentication, admission and invitation entry points remain available. Changing commerce mode deletes no personal history, companies or memberships.


The Manta CLI offers only B2B and mixed application creation. The native Medusa personal/B2C profile shown above explains the underlying commerce model; it is not a third CLI choice.
