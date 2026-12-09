---
title: "Manta Core"
lang: "en"
publicURL: "https://mantajs.com/docs/core/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/core.md"
---

# Manta Core

Source: https://mantajs.com/docs/core/

Core lets several customers buy for the same company and share its addresses, carts and order history. Use this overview to understand what Core adds, then install it and connect your customer storefront through the Store API.

<a id="does"></a>
## Companies and buyers

- **Company** (`Company`): the purchasing account of a customer organisation, with its currency, billing address and shipping addresses.
- **Buyer membership** (`Buyer`): the link between a Medusa customer and one company. A customer can have memberships in several companies and still make personal purchases.
- **Company group** (`CompanyGroup`): companies targeted by the same Medusa price lists and promotions.

<a id="purchases"></a>
## Company purchases

A company cart can be shared by its buyers. For example, Alice creates a cart for Acme and Karim places the order. The order remains linked to Acme; Core records who created the cart and who placed the order. Revoking Alice’s buyer membership later keeps that history.

Carts and orders use Medusa’s commerce engines. Core supplies the company context for pricing and promotions, while Medusa handles calculations, payments, inventory and fulfilment.

<a id="admin-and-storefront"></a>
## Admin and storefront

Your merchant team manages company accounts through Core’s pages in the Medusa Admin, with or without Manta Dashboard. Developers connect the customer storefront to Core’s Store API and merchant operations to its Admin API. These APIs run in your Medusa backend; the frontend must use the route family matching the authenticated caller.

[Install Core](core/installation.md)

[Explore the Store and Admin APIs](core/api.md)
