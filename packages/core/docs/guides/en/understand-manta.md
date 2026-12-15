# Understand people, companies and access

[Documentation](../../index.md) · [Try the journey](try-manta.md) · [Admission](company-access.md)

A person signs in; a company owns purchasing resources. Core connects them without turning the company into a shared login. Employees can collaborate and leave without taking its history with them.

## Four identities to keep distinct

| Concept | Meaning |
| --- | --- |
| **Customer** | A native Medusa customer identity. Camille signs in with her own account. Personal purchases use this context. |
| **Company** | A purchasing account such as Atelier Rivage, with currency, billing/shipping addresses and business history. |
| **Buyer** | The membership connecting a Customer to a Company. The membership and Company must be active for company access. |
| **User** | A native Medusa merchant identity used in Admin. Company membership does not create an Admin account. |

One Customer can have several Buyers, one per company. Several Customers can be Buyers in one Company. A CompanyGroup labels companies for commercial targeting; it grants no access to another company's resources.

```mermaid
flowchart LR
  C[Camille · Customer] --> A[Buyer in Atelier Rivage]
  C --> B[Buyer in Maison Serein]
  N[Noa · Customer] --> D[Buyer in Atelier Rivage]
  A --> R[Atelier Rivage · Company]
  D --> R
  B --> S[Maison Serein · Company]
  R --> H[Shared carts, addresses and orders]
```

![One Customer can represent several Companies. Colleagues in the same Company share its resources.](../../images/identity-en.svg)

## Authentication answers who; membership answers for whom

Medusa authenticates Customers and manages passwords. Core checks whether that person can act for the requested company on each company request. The storefront's account selector expresses that choice; it is not the authorization boundary. Editing a URL or another `company_id` cannot replace server membership checks.

Company Store requests require a signed-in Customer, an active Buyer linking that Customer to the requested Company, and an active Company. A valid personal login alone does not satisfy those conditions. The merchant uses native User authentication and applicable merchant authorization instead.

## Three separate events during registration

1. **Create or recover a login:** establish the person's native Customer identity.
2. **Admit the business:** apply the merchant's registration policy to a new application.
3. **Activate membership:** grant access through merchant application approval, immediate-mode registration, explicit invitation acceptance or an authorized merchant membership operation.

In default review, a pending application has no Company or Buyer. Approval creates or explicitly selects an active Company and activates the application's recorded Customer as a Buyer in the same transaction. The first applicant can then open its workspace. Invitations remain the entry path for additional people. [Follow the states](company-access.md#follow-the-default-review-journey).

## Equal company access in Core

Active Buyers access shared company purchasing resources. Core 1.1.0-alpha.3 adds [Admin and Employee roles](company-roles.md), with existing memberships and new applicants defaulting to Admin. Employee preparation access does not itself permit placing orders. Custom roles, department visibility and financial approval policies are separate concerns.

The merchant controls admission, suspension and Buyer membership in Admin. Approving a company application is distinct from approving a purchase. Design a separate extension if purchases need a manager's sign-off.

## What survives when someone leaves?

Company carts, addresses and orders belong to the Company. Removing Camille's membership blocks subsequent company access, including calls with an existing session. Her personal account and other memberships stay separate. Historical provenance remains: an order may record Camille as cart creator and Noa as the person who placed it.

Suspending a Company blocks all its Buyers. Restoring a company and granting a particular Buyer are separate decisions. [Membership removal and old links](invite-colleagues.md#remove-access-without-erasing-history).

## Three application parts

| Part | Its job |
| --- | --- |
| Medusa + Manta Core backend | Persist policies, memberships and attribution; authorize requests; run native commerce with the correct commercial context. |
| Storefront (Carbon here) | Personal/business registration, invitation acceptance, account selection and company purchasing screens. |
| Admin | Merchant application review, company/member management, invitations, commercial settings and company orders. |

The backend is authoritative; hiding a menu item is presentation. Exact relationships and extension points: [data](../../data.md), [security](../../security.md), [integration map](../../integration-recipes.md).
