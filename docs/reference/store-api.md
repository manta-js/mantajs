# Store API · Manta Core 1.1.0-beta.4

[English guide](../en/index.md) · [Guide français](../fr/index.md)

Storefront routes for company accounts, catalogues, carts and orders. Each link opens the route implementation. Access depends on the active company, permissions and installed features.

Les routes storefront pour les comptes entreprises, le catalogue, les paniers et les commandes. Chaque lien ouvre le code de la route. L’accès dépend de l’entreprise active, des droits et des fonctionnalités installées.

[Company contracts · Contrats entreprise](../../packages/core/docs/api.md) · [Native Medusa · Contrats délégués](../../packages/core/docs/native-api.md)

| Method · Méthode | Route | Source |
| --- | --- | --- |
| GET, POST | `/store/b2b/admission-requests` | [TypeScript](../../packages/core/src/api/store/b2b/admission-requests/route.ts) |
| GET | `/store/b2b/admission-requests/:id` | [TypeScript](../../packages/core/src/api/store/b2b/admission-requests/%5Bid%5D/route.ts) |
| GET | `/store/b2b/admission-settings` | [TypeScript](../../packages/core/src/api/store/b2b/admission-settings/route.ts) |
| GET, POST | `/store/b2b/companies/:company_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/route.ts) |
| GET, POST | `/store/b2b/companies/:company_id/addresses` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/addresses/route.ts) |
| DELETE, GET, POST | `/store/b2b/companies/:company_id/addresses/:address_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/addresses/%5Baddress_id%5D/route.ts) |
| POST | `/store/b2b/companies/:company_id/buyers/:customer_id/role` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/buyers/%5Bcustomer_id%5D/role/route.ts) |
| GET, POST | `/store/b2b/companies/:company_id/carts` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/route.ts) |
| GET, POST | `/store/b2b/companies/:company_id/carts/:cart_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/complete` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/complete/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/customer` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/customer/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-item-intents` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/line-item-intents/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-items` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/line-items/route.ts) |
| DELETE, POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-items/:line_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/line-items/%5Bline_id%5D/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-collections` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/payment-collections/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-collections/:payment_collection_id/payment-sessions/:session_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/payment-collections/%5Bpayment_collection_id%5D/payment-sessions/%5Bsession_id%5D/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/payment-sessions/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions/:session_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/payment-sessions/%5Bsession_id%5D/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/promotions` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/promotions/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-methods` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/shipping-methods/route.ts) |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-options` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/shipping-options/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-options/:option_id/calculate` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/shipping-options/%5Boption_id%5D/calculate/route.ts) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/taxes` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/carts/%5Bcart_id%5D/taxes/route.ts) |
| GET, POST | `/store/b2b/companies/:company_id/invitations` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/invitations/route.ts) |
| POST | `/store/b2b/companies/:company_id/invitations/:invitation_id/retry` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/invitations/%5Binvitation_id%5D/retry/route.ts) |
| POST | `/store/b2b/companies/:company_id/invitations/:invitation_id/revoke` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/invitations/%5Binvitation_id%5D/revoke/route.ts) |
| GET | `/store/b2b/companies/:company_id/members` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/members/route.ts) |
| GET | `/store/b2b/companies/:company_id/orders` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/orders/route.ts) |
| GET | `/store/b2b/companies/:company_id/orders/:order_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/orders/%5Border_id%5D/route.ts) |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/accept` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/orders/%5Border_id%5D/transfer/accept/route.ts) |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/cancel` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/orders/%5Border_id%5D/transfer/cancel/route.ts) |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/decline` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/orders/%5Border_id%5D/transfer/decline/route.ts) |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/request` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/orders/%5Border_id%5D/transfer/request/route.ts) |
| POST | `/store/b2b/companies/:company_id/payment-collections` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/payment-collections/route.ts) |
| GET | `/store/b2b/companies/:company_id/product-variants` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/product-variants/route.ts) |
| GET | `/store/b2b/companies/:company_id/product-variants/:variant_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/product-variants/%5Bvariant_id%5D/route.ts) |
| GET | `/store/b2b/companies/:company_id/products` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/products/route.ts) |
| GET | `/store/b2b/companies/:company_id/products/:product_id` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/products/%5Bproduct_id%5D/route.ts) |
| POST | `/store/b2b/companies/:company_id/returns` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/returns/route.ts) |
| GET | `/store/b2b/companies/:company_id/search` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/search/route.ts) |
| POST | `/store/b2b/companies/:company_id/shipping-options/:option_id/calculate` | [TypeScript](../../packages/core/src/api/store/b2b/companies/%5Bcompany_id%5D/shipping-options/%5Boption_id%5D/calculate/route.ts) |
| POST | `/store/b2b/invitations/accept` | [TypeScript](../../packages/core/src/api/store/b2b/invitations/accept/route.ts) |
| POST | `/store/b2b/invitations/claim` | [TypeScript](../../packages/core/src/api/store/b2b/invitations/claim/route.ts) |
| GET, POST | `/store/b2b/me/companies` | [TypeScript](../../packages/core/src/api/store/b2b/me/companies/route.ts) |
| GET | `/store/b2b/starter-capabilities` | [TypeScript](../../packages/core/src/api/store/b2b/starter-capabilities/route.ts) |
| GET | `/store/product-variants` | [TypeScript](../../packages/core/src/api/store/product-variants/route.ts) |
| GET | `/store/product-variants/:id` | [TypeScript](../../packages/core/src/api/store/product-variants/%5Bid%5D/route.ts) |
| GET | `/store/products` | [TypeScript](../../packages/core/src/api/store/products/route.ts) |
| GET | `/store/products/:id` | [TypeScript](../../packages/core/src/api/store/products/%5Bid%5D/route.ts) |
