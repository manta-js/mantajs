---
title: "Core data model"
lang: "en"
publicURL: "https://mantajs.com/docs/core/data-model/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/core/data-model.md"
---

# Core data model

Source: https://mantajs.com/docs/core/data-model/

Use this page when writing backend code that reads company data or links it to native Medusa carts and orders. Core stores company accounts, buyer memberships, groups and addresses in its b2b_core module. Follow the object and link tables, then apply the access rules before using Query or a workflow.

<a id="overview"></a>
## Overview

Data model

```
Customer (Medusa) ──< Buyer >── Company ──< CompanyAddress
                                   │
                                   └──< CompanyGroupMembership >── CompanyGroup

Cart (Medusa)  ── CartContext  ──> Company     one company per cart
Order (Medusa) ── OrderContext ──> Company     one company per order
```

A Medusa module groups related data and backend logic. Core’s b2b_core module contains company data; native Medusa modules retain Customers, Carts and Orders. A customer can belong to several companies. Each company has its own addresses and can belong to several company groups. A company cart or order is linked to exactly one company; personal purchases have no company context.

<a id="objects"></a>
## Objects

| Object | Main fields and rules |
| --- | --- |
| `Company` | `name`, unique `slug`, `currency_code` (default `eur`), `status` (`active` or `suspended`), `metadata`. |
| `CompanyAddress` | `kind` (`billing` or `shipping`), `label`, `first_name`, `last_name`, `address_1`, `address_2`, `city`, `postal_code`, `country_code`, `province`, `phone`, `is_default_shipping`. At most one non-deleted billing address and one default shipping address per company. |
| `Buyer` | `company_id`, `customer_id`, `active`. One membership per company and customer. Revoke it by deactivating it; reactivate the same membership. |
| `CompanyGroup` | `name`, `description`. |
| `CompanyGroupMembership` | `company_id`, `company_group_id`. |
| `CartContext` | unique `cart_id`, `company_id`, creator’s `customer_id`, `origin`. |
| `OrderContext` | unique `order_id`, `company_id`, `customer_id`, `origin`, `placed_by_actor_type`, `placed_by_actor_id`, `snapshot`. |
| `CommerceSetting` | `mode`: `mixed` or `b2b_only`. Read by Dashboard. |

Three technical objects complete the module: `OrderPlacement` (order provenance), `CartHold` (a purchase hold on a cart, owned by another module or by a Core cart-to-draft transfer) and `CartDraftPreparation` (preparing a draft order from a cart). All Core objects, like Medusa models, have an ID, timestamps and soft deletion.

> `origin` (`store`, `admin`, `import`, `system`, `legacy`) and `placed_by_actor_type` (`customer`, `user`, `system`) record where an order came from and who placed it. They grant no access.

<a id="links-to-medusa-objects"></a>
## Links to Medusa objects

Module links connect records owned by different Medusa modules without copying them. Query is Medusa’s backend read service: it follows these links using the aliases below. An alias is the field name used to reach the related records.

| From | Alias | To |
| --- | --- | --- |
| `Customer` | `customer.b2b_buyers` | their buyer memberships (`Buyer`) |
| `Cart` | `cart.b2b_context` | its company context (`CartContext`) |
| `Order` | `order.b2b_context` | its company context (`OrderContext`) |

> Reading a link with Query doesn’t check access. Access is checked in the routes, on the server.

<a id="attribution-and-snapshot"></a>
## Data kept when an order is placed

- A shared cart keeps its creator, even when a colleague picks it up.
- The person who placed the order is in `OrderContext.placed_by_actor_type` and `placed_by_actor_id`. `Order.customer_id` can still point to the creator.
- When your team creates an order for a company in the Admin, the order can belong to that company without a linked Medusa customer (`Order.customer_id` is empty). The Admin user placing it is recorded separately.
- When the order is placed, a snapshot records the company’s identity (id, name, slug, currency), the addresses and the contact email. Later changes to the company don’t rewrite past orders.

<a id="rules"></a>
## Rules

- Attaching a cart to the same company twice returns the existing link. Attaching it to another company is refused.
- Suspending a company blocks its buyers’ access to its Store routes. Merchants can still view and manage its orders in the Admin.
- Revoking a buyer’s membership keeps the history.
- A company with orders can’t be deleted through the API.
- Use Core workflows for writes. Direct CRUD service calls do not check the caller’s access or run the extension validators; reserve them for authorised backend code.

[Core workflows and extensions](extending.md)
