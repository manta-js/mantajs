# Store API · Manta Core 1.1.0-beta.5 (candidate)

[English guide](../en/index.md) · [Guide français](../fr/index.md)

Storefront routes for company accounts, catalogues, carts and orders. Each link opens the route implementation. Access depends on the active company, permissions and installed features.

Les routes storefront pour les comptes entreprises, le catalogue, les paniers et les commandes. Chaque lien ouvre le code de la route. L’accès dépend de l’entreprise active, des droits et des fonctionnalités installées.

[Company contracts · Contrats entreprise](../../packages/core/docs/api.md) · [Native Medusa · Contrats délégués](../../packages/core/docs/native-api.md)

| Method · Méthode | Route | Source |
| --- | --- | --- |
| GET, POST | `/store/b2b/admission-requests` | [TypeScript](../../packages/core/src/api/store/b2b/admission-requests/route.ts) |
| GET | `/store/b2b/admission-requests/:id` | [TypeScript](../../packages/core/src/api/store/b2b/admission-requests/%5Bid%5D/route.ts) |
| GET | `/store/b2b/admission-settings` | [TypeScript](../../packages/core/src/api/store/b2b/admission-settings/route.ts) |
| GET, POST | `/store/b2b/company` | [TypeScript](../../packages/core/src/api/store/b2b/company/route.ts) |
| GET, POST | `/store/b2b/addresses` | [TypeScript](../../packages/core/src/api/store/b2b/addresses/route.ts) |
| DELETE, GET, POST | `/store/b2b/addresses/:address_id` | [TypeScript](../../packages/core/src/api/store/b2b/addresses/%5Baddress_id%5D/route.ts) |
| POST | `/store/b2b/buyers/:customer_id/role` | [TypeScript](../../packages/core/src/api/store/b2b/buyers/%5Bcustomer_id%5D/role/route.ts) |
| GET, POST | `/store/b2b/carts` | [TypeScript](../../packages/core/src/api/store/b2b/carts/route.ts) |
| GET, POST | `/store/b2b/carts/:cart_id` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/route.ts) |
| POST | `/store/b2b/carts/:cart_id/complete` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/complete/route.ts) |
| POST | `/store/b2b/carts/:cart_id/customer` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/customer/route.ts) |
| POST | `/store/b2b/carts/:cart_id/line-item-intents` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/line-item-intents/route.ts) |
| POST | `/store/b2b/carts/:cart_id/line-items` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/line-items/route.ts) |
| DELETE, POST | `/store/b2b/carts/:cart_id/line-items/:line_id` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/line-items/%5Bline_id%5D/route.ts) |
| POST | `/store/b2b/carts/:cart_id/payment-collections` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/payment-collections/route.ts) |
| POST | `/store/b2b/carts/:cart_id/payment-collections/:payment_collection_id/payment-sessions/:session_id` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/payment-collections/%5Bpayment_collection_id%5D/payment-sessions/%5Bsession_id%5D/route.ts) |
| POST | `/store/b2b/carts/:cart_id/payment-sessions` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/payment-sessions/route.ts) |
| POST | `/store/b2b/carts/:cart_id/payment-sessions/:session_id` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/payment-sessions/%5Bsession_id%5D/route.ts) |
| POST | `/store/b2b/carts/:cart_id/promotions` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/promotions/route.ts) |
| POST | `/store/b2b/carts/:cart_id/shipping-methods` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/shipping-methods/route.ts) |
| GET | `/store/b2b/carts/:cart_id/shipping-options` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/shipping-options/route.ts) |
| POST | `/store/b2b/carts/:cart_id/shipping-options/:option_id/calculate` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/shipping-options/%5Boption_id%5D/calculate/route.ts) |
| POST | `/store/b2b/carts/:cart_id/taxes` | [TypeScript](../../packages/core/src/api/store/b2b/carts/%5Bcart_id%5D/taxes/route.ts) |
| GET, POST | `/store/b2b/invitations` | [TypeScript](../../packages/core/src/api/store/b2b/invitations/route.ts) |
| POST | `/store/b2b/invitations/:invitation_id/retry` | [TypeScript](../../packages/core/src/api/store/b2b/invitations/%5Binvitation_id%5D/retry/route.ts) |
| POST | `/store/b2b/invitations/:invitation_id/revoke` | [TypeScript](../../packages/core/src/api/store/b2b/invitations/%5Binvitation_id%5D/revoke/route.ts) |
| GET | `/store/b2b/members` | [TypeScript](../../packages/core/src/api/store/b2b/members/route.ts) |
| GET | `/store/b2b/orders` | [TypeScript](../../packages/core/src/api/store/b2b/orders/route.ts) |
| GET | `/store/b2b/orders/:order_id` | [TypeScript](../../packages/core/src/api/store/b2b/orders/%5Border_id%5D/route.ts) |
| POST | `/store/b2b/orders/:order_id/transfer/accept` | [TypeScript](../../packages/core/src/api/store/b2b/orders/%5Border_id%5D/transfer/accept/route.ts) |
| POST | `/store/b2b/orders/:order_id/transfer/cancel` | [TypeScript](../../packages/core/src/api/store/b2b/orders/%5Border_id%5D/transfer/cancel/route.ts) |
| POST | `/store/b2b/orders/:order_id/transfer/decline` | [TypeScript](../../packages/core/src/api/store/b2b/orders/%5Border_id%5D/transfer/decline/route.ts) |
| POST | `/store/b2b/orders/:order_id/transfer/request` | [TypeScript](../../packages/core/src/api/store/b2b/orders/%5Border_id%5D/transfer/request/route.ts) |
| POST | `/store/b2b/payment-collections` | [TypeScript](../../packages/core/src/api/store/b2b/payment-collections/route.ts) |
| GET | `/store/b2b/product-variants` | [TypeScript](../../packages/core/src/api/store/b2b/product-variants/route.ts) |
| GET | `/store/b2b/product-variants/:variant_id` | [TypeScript](../../packages/core/src/api/store/b2b/product-variants/%5Bvariant_id%5D/route.ts) |
| GET | `/store/b2b/products` | [TypeScript](../../packages/core/src/api/store/b2b/products/route.ts) |
| GET | `/store/b2b/products/:product_id` | [TypeScript](../../packages/core/src/api/store/b2b/products/%5Bproduct_id%5D/route.ts) |
| POST | `/store/b2b/returns` | [TypeScript](../../packages/core/src/api/store/b2b/returns/route.ts) |
| GET | `/store/b2b/search` | [TypeScript](../../packages/core/src/api/store/b2b/search/route.ts) |
| POST | `/store/b2b/shipping-options/:option_id/calculate` | [TypeScript](../../packages/core/src/api/store/b2b/shipping-options/%5Boption_id%5D/calculate/route.ts) |
| POST | `/store/b2b/invitations/accept` | [TypeScript](../../packages/core/src/api/store/b2b/invitations/accept/route.ts) |
| POST | `/store/b2b/invitations/claim` | [TypeScript](../../packages/core/src/api/store/b2b/invitations/claim/route.ts) |
| GET, POST | `/store/b2b/me/companies` | [TypeScript](../../packages/core/src/api/store/b2b/me/companies/route.ts) |
| GET | `/store/b2b/starter-capabilities` | [TypeScript](../../packages/core/src/api/store/b2b/starter-capabilities/route.ts) |
| GET | `/store/product-variants` | [TypeScript](../../packages/core/src/api/store/product-variants/route.ts) |
| GET | `/store/product-variants/:id` | [TypeScript](../../packages/core/src/api/store/product-variants/%5Bid%5D/route.ts) |
| GET | `/store/products` | [TypeScript](../../packages/core/src/api/store/products/route.ts) |
| GET | `/store/products/:id` | [TypeScript](../../packages/core/src/api/store/products/%5Bid%5D/route.ts) |

## Company context · Entreprise active

Send `X-Manta-Company-Id` on each company request. Select an active membership from `GET /store/b2b/me/companies`. Fetch the selected profile at `GET /store/b2b/company`. Never reuse a cached response between accounts or companies.

Envoyez `X-Manta-Company-Id` avec chaque requête liée à une entreprise. Choisissez un accès actif dans `GET /store/b2b/me/companies`. Lisez la fiche avec `GET /store/b2b/company`. Isolez les caches par compte et par entreprise.

## Sales Desk

- `/store/b2b/sales-proposals/:proposition_id/accept`
- `/store/b2b/sales-proposals/:proposition_id/cancel`
- `/store/b2b/sales-proposals/:proposition_id/checkout-delivery`
- `/store/b2b/sales-proposals/:proposition_id/confirm`
- `/store/b2b/sales-proposals/:proposition_id/documents/:document_id/download`
- `/store/b2b/sales-proposals/:proposition_id/documents`
- `/store/b2b/sales-proposals/:proposition_id/messages`
- `/store/b2b/sales-proposals/:proposition_id/reject`
- `/store/b2b/sales-proposals/:proposition_id/request-change`
- `/store/b2b/sales-proposals/:proposition_id`
- `/store/b2b/sales-proposals`
- `/store/b2b/sales-proposals/transfer-preview`
- `/store/b2b/sales-proposals/transfers/:transfer_id`
