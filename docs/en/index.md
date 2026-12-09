---
title: "Manta documentation"
lang: "en"
publicURL: "https://mantajs.com/docs/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs.md"
---

# Manta documentation

Source: https://mantajs.com/docs/

Add company purchasing to an existing Medusa store. Start with Core for company accounts and buyers, then choose optional plugins for your merchant team and customer storefront. Follow the Quickstart to place a first company order.

<a id="fits"></a>
## How Manta works

Medusa manages the catalogue, pricing, payments, inventory and orders. Manta Core adds a Company (an organisation’s purchasing account) and Buyers (Medusa Customers authorised to buy for that Company). The Admin is your merchant team’s management interface; the storefront is the website your customers use. Quotation adds customer quote requests and Sales Proposals adds merchant offers, using the same negotiation engine in Core.

| Layer | Purpose |
| --- | --- |
| Medusa | Catalogue, pricing, payments, inventory and orders |
| Manta Core | Companies, buyers and shared purchases |
| Business plugins | Buyer quote requests and merchant proposals |
| Manta Dashboard | Optional B2B or mixed Admin |

<a id="modules"></a>
## Plugins and roadmap

Core, Dashboard, Quotation and Sales Proposals are published on npm. Core works in the native Medusa Admin. Add Dashboard for B2B (company purchasing) or mixed B2B/B2C (company and personal purchasing) navigation. Quotation and Sales Proposals are optional plugins that activate two uses of Core’s shared negotiation engine: buyer quote requests and merchant offers. You can install either plugin with Core. The other plugins listed below are planned; no release date or availability is announced.

| Plugin | Status | Purpose |
| --- | --- | --- |
| [Manta Core](core.md) | Published | Company accounts, buyer memberships, company groups, addresses, company carts, draft orders and orders. |
| [Manta Dashboard](dashboard.md) | Published | An optional Admin interface organised for B2B or mixed commerce. The catalogue is shared. |
| [Quotation](quotation.md) | Published | Quote requests from buyers. |
| [Sales Proposals](sales-proposals.md) | Published | Offers prepared by your sales team. |
| Payment Terms | Planned | Company payment schedules. |
| Bank Transfer | Planned | Payments by bank transfer. |
| Documents | Planned | Generation of commercial documents. |
| Consignment | Planned | Consignment stock and sales. |
| Approvals | Planned | Company purchasing approval flows. |
| Store Credit | Planned | Credit available to a company. |
| Packaging Units | Planned | Purchasing by pack or multiple. |
| CRM | Planned | Company contacts and commercial follow-up. |
| Sales Teams | Planned | Sales portfolios and team activity. |

<a id="quickstart"></a>
## Quickstart

Install Core in an existing Medusa application. Add Dashboard if you want its B2B or mixed navigation. The full guide walks you through configuration and your first company order. A Manta project CLI and storefront starters are planned to simplify setup; for now, follow the manual installation.

1. Install Core, register it in Medusa and run the migrations.
2. Optionally configure Manta Dashboard, then start Medusa.
3. Create a company, add a buyer and prepare an order in the Admin.

[Follow the full Quickstart](quickstart.md)
