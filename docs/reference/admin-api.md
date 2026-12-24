# Admin API · Manta Core 1.1.0-beta.8

[English guide](../en/index.md) · [Guide français](../fr/index.md)

Merchant routes for managing companies and B2B operations. Each link opens the route implementation. Access depends on the active company, permissions and installed features.

Les routes marchandes pour gérer les entreprises et les opérations B2B. Chaque lien ouvre le code de la route. L’accès dépend de l’entreprise active, des droits et des fonctionnalités installées.

[Company contracts · Contrats entreprise](../../packages/core/docs/api.md) · [Native Medusa · Contrats délégués](../../packages/core/docs/native-api.md)

| Method · Méthode | Route | Source |
| --- | --- | --- |
| GET | `/admin/b2b/admission-requests` | [TypeScript](../../packages/core/src/api/admin/b2b/admission-requests/route.ts) |
| GET | `/admin/b2b/admission-requests/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/admission-requests/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/admission-requests/:id/approve` | [TypeScript](../../packages/core/src/api/admin/b2b/admission-requests/%5Bid%5D/approve/route.ts) |
| POST | `/admin/b2b/admission-requests/:id/reject` | [TypeScript](../../packages/core/src/api/admin/b2b/admission-requests/%5Bid%5D/reject/route.ts) |
| GET, POST | `/admin/b2b/admission-settings` | [TypeScript](../../packages/core/src/api/admin/b2b/admission-settings/route.ts) |
| GET | `/admin/b2b/buyers` | [TypeScript](../../packages/core/src/api/admin/b2b/buyers/route.ts) |
| GET, POST | `/admin/b2b/buyers/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/buyers/%5Bid%5D/route.ts) |
| GET, POST | `/admin/b2b/buyers/:id/addresses` | [TypeScript](../../packages/core/src/api/admin/b2b/buyers/%5Bid%5D/addresses/route.ts) |
| DELETE, GET, POST | `/admin/b2b/buyers/:id/addresses/:address_id` | [TypeScript](../../packages/core/src/api/admin/b2b/buyers/%5Bid%5D/addresses/%5Baddress_id%5D/route.ts) |
| GET, POST | `/admin/b2b/campaigns` | [TypeScript](../../packages/core/src/api/admin/b2b/campaigns/route.ts) |
| DELETE, GET, POST | `/admin/b2b/campaigns/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/campaigns/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/campaigns/:id/promotions` | [TypeScript](../../packages/core/src/api/admin/b2b/campaigns/%5Bid%5D/promotions/route.ts) |
| GET | `/admin/b2b/carts` | [TypeScript](../../packages/core/src/api/admin/b2b/carts/route.ts) |
| GET | `/admin/b2b/carts/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/carts/%5Bid%5D/route.ts) |
| GET | `/admin/b2b/carts/:id/activity` | [TypeScript](../../packages/core/src/api/admin/b2b/carts/%5Bid%5D/activity/route.ts) |
| POST | `/admin/b2b/carts/:id/draft` | [TypeScript](../../packages/core/src/api/admin/b2b/carts/%5Bid%5D/draft/route.ts) |
| GET | `/admin/b2b/carts/:id/draft-preparations` | [TypeScript](../../packages/core/src/api/admin/b2b/carts/%5Bid%5D/draft-preparations/route.ts) |
| GET, POST | `/admin/b2b/claims` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/route.ts) |
| GET | `/admin/b2b/claims/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/claims/:id/cancel` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/cancel/route.ts) |
| POST | `/admin/b2b/claims/:id/claim-items` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/claim-items/route.ts) |
| DELETE, POST | `/admin/b2b/claims/:id/claim-items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/claim-items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/claims/:id/inbound/items` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/inbound/items/route.ts) |
| DELETE, POST | `/admin/b2b/claims/:id/inbound/items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/inbound/items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/claims/:id/inbound/shipping-method` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/inbound/shipping-method/route.ts) |
| DELETE, POST | `/admin/b2b/claims/:id/inbound/shipping-method/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/inbound/shipping-method/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/claims/:id/outbound/items` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/outbound/items/route.ts) |
| DELETE, POST | `/admin/b2b/claims/:id/outbound/items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/outbound/items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/claims/:id/outbound/shipping-method` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/outbound/shipping-method/route.ts) |
| DELETE, POST | `/admin/b2b/claims/:id/outbound/shipping-method/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/outbound/shipping-method/%5Baction_id%5D/route.ts) |
| DELETE, POST | `/admin/b2b/claims/:id/request` | [TypeScript](../../packages/core/src/api/admin/b2b/claims/%5Bid%5D/request/route.ts) |
| GET | `/admin/b2b/commerce-context` | [TypeScript](../../packages/core/src/api/admin/b2b/commerce-context/route.ts) |
| GET, POST | `/admin/b2b/companies` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/route.ts) |
| GET, POST | `/admin/b2b/companies/:company_id` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/route.ts) |
| GET, POST | `/admin/b2b/companies/:company_id/addresses` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/addresses/route.ts) |
| DELETE, POST | `/admin/b2b/companies/:company_id/addresses/:address_id` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/addresses/%5Baddress_id%5D/route.ts) |
| GET, POST | `/admin/b2b/companies/:company_id/billing-address` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/billing-address/route.ts) |
| GET | `/admin/b2b/companies/:company_id/buyer-candidates` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/buyer-candidates/route.ts) |
| GET, POST | `/admin/b2b/companies/:company_id/buyers` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/buyers/route.ts) |
| DELETE | `/admin/b2b/companies/:company_id/buyers/:customer_id` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/buyers/%5Bcustomer_id%5D/route.ts) |
| POST | `/admin/b2b/companies/:company_id/buyers/:customer_id/role` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/buyers/%5Bcustomer_id%5D/role/route.ts) |
| POST | `/admin/b2b/companies/:company_id/buyers/create` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/buyers/create/route.ts) |
| GET, POST | `/admin/b2b/companies/:company_id/invitations` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/invitations/route.ts) |
| GET | `/admin/b2b/companies/:company_id/orders` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/%5Bcompany_id%5D/orders/route.ts) |
| GET | `/admin/b2b/companies/filter-options` | [TypeScript](../../packages/core/src/api/admin/b2b/companies/filter-options/route.ts) |
| GET, POST | `/admin/b2b/company-groups` | [TypeScript](../../packages/core/src/api/admin/b2b/company-groups/route.ts) |
| DELETE, GET, POST | `/admin/b2b/company-groups/:group_id` | [TypeScript](../../packages/core/src/api/admin/b2b/company-groups/%5Bgroup_id%5D/route.ts) |
| GET, POST | `/admin/b2b/company-groups/:group_id/companies` | [TypeScript](../../packages/core/src/api/admin/b2b/company-groups/%5Bgroup_id%5D/companies/route.ts) |
| DELETE | `/admin/b2b/company-groups/:group_id/companies/:company_id` | [TypeScript](../../packages/core/src/api/admin/b2b/company-groups/%5Bgroup_id%5D/companies/%5Bcompany_id%5D/route.ts) |
| GET | `/admin/b2b/customers/:customer_id/companies` | [TypeScript](../../packages/core/src/api/admin/b2b/customers/%5Bcustomer_id%5D/companies/route.ts) |
| GET, POST | `/admin/b2b/draft-orders` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/route.ts) |
| DELETE, GET, POST | `/admin/b2b/draft-orders/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/draft-orders/:id/convert-to-order` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/convert-to-order/route.ts) |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/route.ts) |
| POST | `/admin/b2b/draft-orders/:id/edit/confirm` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/confirm/route.ts) |
| POST | `/admin/b2b/draft-orders/:id/edit/items` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/items/route.ts) |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/draft-orders/:id/edit/items/item/:item_id` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/items/item/%5Bitem_id%5D/route.ts) |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/promotions` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/promotions/route.ts) |
| POST | `/admin/b2b/draft-orders/:id/edit/request` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/request/route.ts) |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/shipping-methods/route.ts) |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/shipping-methods/%5Baction_id%5D/route.ts) |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/method/:method_id` | [TypeScript](../../packages/core/src/api/admin/b2b/draft-orders/%5Bid%5D/edit/shipping-methods/method/%5Bmethod_id%5D/route.ts) |
| GET, POST | `/admin/b2b/exchanges` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/route.ts) |
| GET | `/admin/b2b/exchanges/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/exchanges/:id/cancel` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/cancel/route.ts) |
| POST | `/admin/b2b/exchanges/:id/inbound/items` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/inbound/items/route.ts) |
| DELETE, POST | `/admin/b2b/exchanges/:id/inbound/items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/inbound/items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/exchanges/:id/inbound/shipping-method` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/inbound/shipping-method/route.ts) |
| DELETE, POST | `/admin/b2b/exchanges/:id/inbound/shipping-method/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/inbound/shipping-method/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/exchanges/:id/outbound/items` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/outbound/items/route.ts) |
| DELETE, POST | `/admin/b2b/exchanges/:id/outbound/items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/outbound/items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/exchanges/:id/outbound/shipping-method` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/outbound/shipping-method/route.ts) |
| DELETE, POST | `/admin/b2b/exchanges/:id/outbound/shipping-method/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/outbound/shipping-method/%5Baction_id%5D/route.ts) |
| DELETE, POST | `/admin/b2b/exchanges/:id/request` | [TypeScript](../../packages/core/src/api/admin/b2b/exchanges/%5Bid%5D/request/route.ts) |
| POST | `/admin/b2b/fulfillments/:id/cancel` | [TypeScript](../../packages/core/src/api/admin/b2b/fulfillments/%5Bid%5D/cancel/route.ts) |
| GET | `/admin/b2b/invitations` | [TypeScript](../../packages/core/src/api/admin/b2b/invitations/route.ts) |
| GET | `/admin/b2b/invitations/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/invitations/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/invitations/:id/retry` | [TypeScript](../../packages/core/src/api/admin/b2b/invitations/%5Bid%5D/retry/route.ts) |
| POST | `/admin/b2b/invitations/:id/revoke` | [TypeScript](../../packages/core/src/api/admin/b2b/invitations/%5Bid%5D/revoke/route.ts) |
| POST | `/admin/b2b/order-changes/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/order-changes/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/order-edits` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/route.ts) |
| DELETE | `/admin/b2b/order-edits/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/order-edits/:id/confirm` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/%5Bid%5D/confirm/route.ts) |
| POST | `/admin/b2b/order-edits/:id/items` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/%5Bid%5D/items/route.ts) |
| DELETE, POST | `/admin/b2b/order-edits/:id/items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/%5Bid%5D/items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/order-edits/:id/items/item/:item_id` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/%5Bid%5D/items/item/%5Bitem_id%5D/route.ts) |
| POST | `/admin/b2b/order-edits/:id/request` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/%5Bid%5D/request/route.ts) |
| POST | `/admin/b2b/order-edits/:id/shipping-method` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/%5Bid%5D/shipping-method/route.ts) |
| DELETE, POST | `/admin/b2b/order-edits/:id/shipping-method/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/order-edits/%5Bid%5D/shipping-method/%5Baction_id%5D/route.ts) |
| GET, POST | `/admin/b2b/orders` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/route.ts) |
| GET, POST | `/admin/b2b/orders/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/orders/:id/archive` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/archive/route.ts) |
| POST | `/admin/b2b/orders/:id/cancel` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/cancel/route.ts) |
| GET | `/admin/b2b/orders/:id/changes` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/changes/route.ts) |
| POST | `/admin/b2b/orders/:id/complete` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/complete/route.ts) |
| GET | `/admin/b2b/orders/:id/context` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/context/route.ts) |
| POST | `/admin/b2b/orders/:id/credit-lines` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/credit-lines/route.ts) |
| POST | `/admin/b2b/orders/:id/fulfillments` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/fulfillments/route.ts) |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/cancel` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/fulfillments/%5Bfulfillment_id%5D/cancel/route.ts) |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/mark-as-delivered` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/fulfillments/%5Bfulfillment_id%5D/mark-as-delivered/route.ts) |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/shipments` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/fulfillments/%5Bfulfillment_id%5D/shipments/route.ts) |
| GET | `/admin/b2b/orders/:id/line-items` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/line-items/route.ts) |
| POST | `/admin/b2b/orders/:id/payment-sessions/authorize` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/payment-sessions/authorize/route.ts) |
| GET | `/admin/b2b/orders/:id/preview` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/preview/route.ts) |
| GET | `/admin/b2b/orders/:id/shipping-options` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/%5Bid%5D/shipping-options/route.ts) |
| GET, POST | `/admin/b2b/orders/export` | [TypeScript](../../packages/core/src/api/admin/b2b/orders/export/route.ts) |
| POST | `/admin/b2b/payment-collections` | [TypeScript](../../packages/core/src/api/admin/b2b/payment-collections/route.ts) |
| DELETE | `/admin/b2b/payment-collections/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/payment-collections/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/payment-collections/:id/mark-as-paid` | [TypeScript](../../packages/core/src/api/admin/b2b/payment-collections/%5Bid%5D/mark-as-paid/route.ts) |
| POST | `/admin/b2b/payment-collections/:id/payment-sessions` | [TypeScript](../../packages/core/src/api/admin/b2b/payment-collections/%5Bid%5D/payment-sessions/route.ts) |
| GET | `/admin/b2b/payments` | [TypeScript](../../packages/core/src/api/admin/b2b/payments/route.ts) |
| GET | `/admin/b2b/payments/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/payments/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/payments/:id/capture` | [TypeScript](../../packages/core/src/api/admin/b2b/payments/%5Bid%5D/capture/route.ts) |
| POST | `/admin/b2b/payments/:id/refund` | [TypeScript](../../packages/core/src/api/admin/b2b/payments/%5Bid%5D/refund/route.ts) |
| GET, POST | `/admin/b2b/price-lists` | [TypeScript](../../packages/core/src/api/admin/b2b/price-lists/route.ts) |
| DELETE, GET, POST | `/admin/b2b/price-lists/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/price-lists/%5Bid%5D/route.ts) |
| GET, POST | `/admin/b2b/price-lists/:id/audience` | [TypeScript](../../packages/core/src/api/admin/b2b/price-lists/%5Bid%5D/audience/route.ts) |
| POST | `/admin/b2b/price-lists/:id/audience/validate` | [TypeScript](../../packages/core/src/api/admin/b2b/price-lists/%5Bid%5D/audience/validate/route.ts) |
| GET | `/admin/b2b/price-lists/:id/prices` | [TypeScript](../../packages/core/src/api/admin/b2b/price-lists/%5Bid%5D/prices/route.ts) |
| POST | `/admin/b2b/price-lists/:id/prices/batch` | [TypeScript](../../packages/core/src/api/admin/b2b/price-lists/%5Bid%5D/prices/batch/route.ts) |
| POST | `/admin/b2b/price-lists/:id/products` | [TypeScript](../../packages/core/src/api/admin/b2b/price-lists/%5Bid%5D/products/route.ts) |
| GET, POST | `/admin/b2b/promotions` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/route.ts) |
| DELETE, GET, POST | `/admin/b2b/promotions/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/%5Bid%5D/route.ts) |
| GET | `/admin/b2b/promotions/:id/:rule_type` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/%5Bid%5D/%5Brule_type%5D/route.ts) |
| GET, POST | `/admin/b2b/promotions/:id/audience` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/%5Bid%5D/audience/route.ts) |
| POST | `/admin/b2b/promotions/:id/audience/validate` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/%5Bid%5D/audience/validate/route.ts) |
| POST | `/admin/b2b/promotions/:id/buy-rules/batch` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/%5Bid%5D/buy-rules/batch/route.ts) |
| POST | `/admin/b2b/promotions/:id/rules/batch` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/%5Bid%5D/rules/batch/route.ts) |
| POST | `/admin/b2b/promotions/:id/target-rules/batch` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/%5Bid%5D/target-rules/batch/route.ts) |
| GET | `/admin/b2b/promotions/rule-attribute-options/:rule_type` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/rule-attribute-options/%5Brule_type%5D/route.ts) |
| GET | `/admin/b2b/promotions/rule-value-options/:rule_type/:rule_attribute_id` | [TypeScript](../../packages/core/src/api/admin/b2b/promotions/rule-value-options/%5Brule_type%5D/%5Brule_attribute_id%5D/route.ts) |
| GET, POST | `/admin/b2b/reservations` | [TypeScript](../../packages/core/src/api/admin/b2b/reservations/route.ts) |
| DELETE, GET, POST | `/admin/b2b/reservations/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/reservations/%5Bid%5D/route.ts) |
| GET, POST | `/admin/b2b/returns` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/route.ts) |
| GET, POST | `/admin/b2b/returns/:id` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/route.ts) |
| POST | `/admin/b2b/returns/:id/cancel` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/cancel/route.ts) |
| POST | `/admin/b2b/returns/:id/dismiss-items` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/dismiss-items/route.ts) |
| DELETE, POST | `/admin/b2b/returns/:id/dismiss-items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/dismiss-items/%5Baction_id%5D/route.ts) |
| DELETE, POST | `/admin/b2b/returns/:id/receive` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/receive/route.ts) |
| POST | `/admin/b2b/returns/:id/receive-items` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/receive-items/route.ts) |
| DELETE, POST | `/admin/b2b/returns/:id/receive-items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/receive-items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/returns/:id/receive/confirm` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/receive/confirm/route.ts) |
| DELETE, POST | `/admin/b2b/returns/:id/request` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/request/route.ts) |
| POST | `/admin/b2b/returns/:id/request-items` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/request-items/route.ts) |
| DELETE, POST | `/admin/b2b/returns/:id/request-items/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/request-items/%5Baction_id%5D/route.ts) |
| POST | `/admin/b2b/returns/:id/shipping-method` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/shipping-method/route.ts) |
| DELETE, POST | `/admin/b2b/returns/:id/shipping-method/:action_id` | [TypeScript](../../packages/core/src/api/admin/b2b/returns/%5Bid%5D/shipping-method/%5Baction_id%5D/route.ts) |
| GET | `/admin/b2b/search` | [TypeScript](../../packages/core/src/api/admin/b2b/search/route.ts) |
| GET | `/admin/b2b/settings/commerce` | [TypeScript](../../packages/core/src/api/admin/b2b/settings/commerce/route.ts) |
| GET, POST | `/admin/customer-groups` | [TypeScript](../../packages/core/src/api/admin/customer-groups/route.ts) |
| DELETE, GET, POST | `/admin/customer-groups/:id` | [TypeScript](../../packages/core/src/api/admin/customer-groups/%5Bid%5D/route.ts) |
| POST | `/admin/customer-groups/:id/customers` | [TypeScript](../../packages/core/src/api/admin/customer-groups/%5Bid%5D/customers/route.ts) |
| GET, POST | `/admin/customers` | [TypeScript](../../packages/core/src/api/admin/customers/route.ts) |
| DELETE, GET, POST | `/admin/customers/:id` | [TypeScript](../../packages/core/src/api/admin/customers/%5Bid%5D/route.ts) |
| GET, POST | `/admin/customers/:id/addresses` | [TypeScript](../../packages/core/src/api/admin/customers/%5Bid%5D/addresses/route.ts) |
| DELETE, GET, POST | `/admin/customers/:id/addresses/:address_id` | [TypeScript](../../packages/core/src/api/admin/customers/%5Bid%5D/addresses/%5Baddress_id%5D/route.ts) |
| POST | `/admin/customers/:id/customer-groups` | [TypeScript](../../packages/core/src/api/admin/customers/%5Bid%5D/customer-groups/route.ts) |
| POST | `/admin/customers/export` | [TypeScript](../../packages/core/src/api/admin/customers/export/route.ts) |
| POST | `/admin/orders/export` | [TypeScript](../../packages/core/src/api/admin/orders/export/route.ts) |
| GET | `/admin/search` | [TypeScript](../../packages/core/src/api/admin/search/route.ts) |

## Commerce settings · Paramètres de commerce

Use `GET /admin/b2b/settings/commerce` to read the settings. Change them in the backend configuration. The compatibility handler for `POST` on this path returns `409 configuration_managed_in_code` without changing any settings.

Lisez les paramètres avec `GET /admin/b2b/settings/commerce` et modifiez-les dans la configuration du backend. Sur cette route, `POST` renvoie `409 configuration_managed_in_code` et ne modifie aucun paramètre.

## Sales Proposal

With Sales Proposal installed, `GET /admin/b2b/sales-proposals?status=confirmed` lists converted proposals. Use `?order_id={id}` to read the corresponding negotiation, including earlier revisions and messages. Payment status is separate.

Avec Sales Proposal, filtrez les propositions converties par `status=confirmed`. Le filtre `order_id` retrouve le dossier de la commande et son historique. Le règlement se consulte séparément.

[Sales Proposal guide](../../packages/sales-proposals/) · [Devis et assistance](https://mantajs.com/fr/docs/plugins/sales-proposals/)

```http
POST /admin/b2b/sales-proposals/:proposition_id/cancel
POST /admin/b2b/sales-proposals/:proposition_id/convert-to-order
GET /admin/b2b/sales-proposals/:proposition_id/delivery-requests
POST /admin/b2b/sales-proposals/:proposition_id/delivery-requests
GET /admin/b2b/sales-proposals/:proposition_id/documents/:document_id/download
GET /admin/b2b/sales-proposals/:proposition_id/documents
POST /admin/b2b/sales-proposals/:proposition_id/documents
GET /admin/b2b/sales-proposals/:proposition_id/follow-up/journal
GET /admin/b2b/sales-proposals/:proposition_id/follow-up
POST /admin/b2b/sales-proposals/:proposition_id/follow-up
GET /admin/b2b/sales-proposals/:proposition_id/messages
GET /admin/b2b/sales-proposals/:proposition_id/notes
POST /admin/b2b/sales-proposals/:proposition_id/notes
GET /admin/b2b/sales-proposals/:proposition_id/print
POST /admin/b2b/sales-proposals/:proposition_id/publish
POST /admin/b2b/sales-proposals/:proposition_id/reject
GET /admin/b2b/sales-proposals/:proposition_id
POST /admin/b2b/sales-proposals/:proposition_id
POST /admin/b2b/sales-proposals/:proposition_id/withdraw
GET /admin/b2b/sales-proposals
POST /admin/b2b/sales-proposals
GET /admin/b2b/sales-proposals/transfer-preview
GET /admin/b2b/sales-proposals/transfers/:transfer_id
GET /admin/b2b/sales-proposals/transfers
GET /admin/b2b/settings/sales-proposals
POST /admin/b2b/settings/sales-proposals
```

### Dashboard editor · Éditeur du Dashboard

```http
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/confirm
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/items/:action_id
DELETE /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/items/:action_id
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/items/item/:item_id
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/items
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/promotions
DELETE /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/promotions
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/request
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit
DELETE /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/shipping-methods/:action_id
DELETE /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/shipping-methods/:action_id
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/shipping-methods/method/:method_id
DELETE /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/shipping-methods/method/:method_id
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id/edit/shipping-methods
GET /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id
POST /admin/b2b/sales-proposals/:proposition_id/native/draft-orders/:id
GET /admin/b2b/sales-proposals/:proposition_id/native/orders/:id/changes
GET /admin/b2b/sales-proposals/:proposition_id/native/orders/:id/preview
GET /admin/b2b/sales-proposals/:proposition_id/native/orders/:id
GET /admin/b2b/sales-proposals/:proposition_id/native/orders/:id/shipping-options
```
