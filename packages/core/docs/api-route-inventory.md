# HTTP route inventory

This inventory lists the route files shipped by Core, including exported aliases. It does not replace the authentication, request body, permission and error contracts in [API](api.md).

| Methods | Path |
| --- | --- |
| DELETE, GET, POST | `/admin/b2b/buyers/:id/addresses/:address_id` |
| GET, POST | `/admin/b2b/buyers/:id/addresses` |
| GET, POST | `/admin/b2b/buyers/:id` |
| GET | `/admin/b2b/buyers` |
| POST | `/admin/b2b/campaigns/:id/promotions` |
| DELETE, GET, POST | `/admin/b2b/campaigns/:id` |
| GET, POST | `/admin/b2b/campaigns` |
| POST | `/admin/b2b/carts/:id/draft` |
| GET | `/admin/b2b/carts/:id/draft-preparations` |
| GET | `/admin/b2b/carts/:id` |
| GET | `/admin/b2b/carts` |
| POST | `/admin/b2b/claims/:id/cancel` |
| DELETE, POST | `/admin/b2b/claims/:id/claim-items/:action_id` |
| POST | `/admin/b2b/claims/:id/claim-items` |
| DELETE, POST | `/admin/b2b/claims/:id/inbound/items/:action_id` |
| POST | `/admin/b2b/claims/:id/inbound/items` |
| DELETE, POST | `/admin/b2b/claims/:id/inbound/shipping-method/:action_id` |
| POST | `/admin/b2b/claims/:id/inbound/shipping-method` |
| DELETE, POST | `/admin/b2b/claims/:id/outbound/items/:action_id` |
| POST | `/admin/b2b/claims/:id/outbound/items` |
| DELETE, POST | `/admin/b2b/claims/:id/outbound/shipping-method/:action_id` |
| POST | `/admin/b2b/claims/:id/outbound/shipping-method` |
| DELETE, POST | `/admin/b2b/claims/:id/request` |
| GET | `/admin/b2b/claims/:id` |
| GET, POST | `/admin/b2b/claims` |
| DELETE, POST | `/admin/b2b/companies/:company_id/addresses/:address_id` |
| GET, POST | `/admin/b2b/companies/:company_id/addresses` |
| GET, POST | `/admin/b2b/companies/:company_id/billing-address` |
| GET | `/admin/b2b/companies/:company_id/buyer-candidates` |
| DELETE | `/admin/b2b/companies/:company_id/buyers/:customer_id` |
| POST | `/admin/b2b/companies/:company_id/buyers/create` |
| GET, POST | `/admin/b2b/companies/:company_id/buyers` |
| GET | `/admin/b2b/companies/:company_id/orders` |
| GET, POST | `/admin/b2b/companies/:company_id` |
| GET | `/admin/b2b/companies/filter-options` |
| GET, POST | `/admin/b2b/companies` |
| DELETE | `/admin/b2b/company-groups/:group_id/companies/:company_id` |
| GET, POST | `/admin/b2b/company-groups/:group_id/companies` |
| DELETE, GET, POST | `/admin/b2b/company-groups/:group_id` |
| GET, POST | `/admin/b2b/company-groups` |
| GET | `/admin/b2b/customers/:customer_id/companies` |
| POST | `/admin/b2b/draft-orders/:id/convert-to-order` |
| POST | `/admin/b2b/draft-orders/:id/edit/confirm` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/items/:action_id` |
| POST | `/admin/b2b/draft-orders/:id/edit/items/item/:item_id` |
| POST | `/admin/b2b/draft-orders/:id/edit/items` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/promotions` |
| POST | `/admin/b2b/draft-orders/:id/edit/request` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/:action_id` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/method/:method_id` |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods` |
| DELETE, GET, POST | `/admin/b2b/draft-orders/:id` |
| GET, POST | `/admin/b2b/draft-orders` |
| POST | `/admin/b2b/exchanges/:id/cancel` |
| DELETE, POST | `/admin/b2b/exchanges/:id/inbound/items/:action_id` |
| POST | `/admin/b2b/exchanges/:id/inbound/items` |
| DELETE, POST | `/admin/b2b/exchanges/:id/inbound/shipping-method/:action_id` |
| POST | `/admin/b2b/exchanges/:id/inbound/shipping-method` |
| DELETE, POST | `/admin/b2b/exchanges/:id/outbound/items/:action_id` |
| POST | `/admin/b2b/exchanges/:id/outbound/items` |
| DELETE, POST | `/admin/b2b/exchanges/:id/outbound/shipping-method/:action_id` |
| POST | `/admin/b2b/exchanges/:id/outbound/shipping-method` |
| DELETE, POST | `/admin/b2b/exchanges/:id/request` |
| GET | `/admin/b2b/exchanges/:id` |
| GET, POST | `/admin/b2b/exchanges` |
| POST | `/admin/b2b/fulfillments/:id/cancel` |
| POST | `/admin/b2b/order-changes/:id` |
| POST | `/admin/b2b/order-edits/:id/confirm` |
| DELETE, POST | `/admin/b2b/order-edits/:id/items/:action_id` |
| POST | `/admin/b2b/order-edits/:id/items/item/:item_id` |
| POST | `/admin/b2b/order-edits/:id/items` |
| POST | `/admin/b2b/order-edits/:id/request` |
| DELETE | `/admin/b2b/order-edits/:id` |
| DELETE, POST | `/admin/b2b/order-edits/:id/shipping-method/:action_id` |
| POST | `/admin/b2b/order-edits/:id/shipping-method` |
| POST | `/admin/b2b/order-edits` |
| POST | `/admin/b2b/orders/:id/archive` |
| POST | `/admin/b2b/orders/:id/cancel` |
| GET | `/admin/b2b/orders/:id/changes` |
| POST | `/admin/b2b/orders/:id/complete` |
| GET | `/admin/b2b/orders/:id/context` |
| POST | `/admin/b2b/orders/:id/credit-lines` |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/cancel` |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/mark-as-delivered` |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/shipments` |
| POST | `/admin/b2b/orders/:id/fulfillments` |
| GET | `/admin/b2b/orders/:id/line-items` |
| POST | `/admin/b2b/orders/:id/payment-sessions/authorize` |
| GET | `/admin/b2b/orders/:id/preview` |
| GET, POST | `/admin/b2b/orders/:id` |
| GET | `/admin/b2b/orders/:id/shipping-options` |
| GET, POST | `/admin/b2b/orders/export` |
| GET, POST | `/admin/b2b/orders` |
| POST | `/admin/b2b/payment-collections/:id/mark-as-paid` |
| POST | `/admin/b2b/payment-collections/:id/payment-sessions` |
| DELETE | `/admin/b2b/payment-collections/:id` |
| POST | `/admin/b2b/payment-collections` |
| POST | `/admin/b2b/payments/:id/capture` |
| POST | `/admin/b2b/payments/:id/refund` |
| GET | `/admin/b2b/payments/:id` |
| GET | `/admin/b2b/payments` |
| GET, POST | `/admin/b2b/price-lists/:id/audience` |
| POST | `/admin/b2b/price-lists/:id/prices/batch` |
| GET | `/admin/b2b/price-lists/:id/prices` |
| POST | `/admin/b2b/price-lists/:id/products` |
| DELETE, GET, POST | `/admin/b2b/price-lists/:id` |
| GET, POST | `/admin/b2b/price-lists` |
| GET | `/admin/b2b/promotions/:id/:rule_type` |
| GET, POST | `/admin/b2b/promotions/:id/audience` |
| POST | `/admin/b2b/promotions/:id/buy-rules/batch` |
| DELETE, GET, POST | `/admin/b2b/promotions/:id` |
| POST | `/admin/b2b/promotions/:id/rules/batch` |
| POST | `/admin/b2b/promotions/:id/target-rules/batch` |
| GET, POST | `/admin/b2b/promotions` |
| GET | `/admin/b2b/promotions/rule-attribute-options/:rule_type` |
| GET | `/admin/b2b/promotions/rule-value-options/:rule_type/:rule_attribute_id` |
| DELETE, GET, POST | `/admin/b2b/reservations/:id` |
| GET, POST | `/admin/b2b/reservations` |
| POST | `/admin/b2b/returns/:id/cancel` |
| DELETE, POST | `/admin/b2b/returns/:id/dismiss-items/:action_id` |
| POST | `/admin/b2b/returns/:id/dismiss-items` |
| POST | `/admin/b2b/returns/:id/receive/confirm` |
| DELETE, POST | `/admin/b2b/returns/:id/receive` |
| DELETE, POST | `/admin/b2b/returns/:id/receive-items/:action_id` |
| POST | `/admin/b2b/returns/:id/receive-items` |
| DELETE, POST | `/admin/b2b/returns/:id/request` |
| DELETE, POST | `/admin/b2b/returns/:id/request-items/:action_id` |
| POST | `/admin/b2b/returns/:id/request-items` |
| GET, POST | `/admin/b2b/returns/:id` |
| DELETE, POST | `/admin/b2b/returns/:id/shipping-method/:action_id` |
| POST | `/admin/b2b/returns/:id/shipping-method` |
| GET, POST | `/admin/b2b/returns` |
| GET | `/admin/b2b/search` |
| GET, POST | `/admin/b2b/settings/commerce` |
| POST | `/admin/customer-groups/:id/customers` |
| DELETE, GET, POST | `/admin/customer-groups/:id` |
| GET, POST | `/admin/customer-groups` |
| DELETE, GET, POST | `/admin/customers/:id/addresses/:address_id` |
| GET, POST | `/admin/customers/:id/addresses` |
| POST | `/admin/customers/:id/customer-groups` |
| DELETE, GET, POST | `/admin/customers/:id` |
| POST | `/admin/customers/export` |
| GET, POST | `/admin/customers` |
| POST | `/admin/orders/export` |
| GET | `/admin/search` |
| DELETE, GET, POST | `/store/b2b/companies/:company_id/addresses/:address_id` |
| GET, POST | `/store/b2b/companies/:company_id/addresses` |
| GET | `/store/b2b/companies/:company_id/members` |
| GET, POST | `/store/b2b/companies/:company_id/invitations` |
| POST | `/store/b2b/companies/:company_id/invitations/:invitation_id/retry` |
| POST | `/store/b2b/companies/:company_id/invitations/:invitation_id/revoke` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/complete` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/customer` |
| DELETE, POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-items/:line_id` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-items` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-item-intents` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-collections/:payment_collection_id/payment-sessions/:session_id` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-collections` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions/:session_id` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/promotions` |
| GET, POST | `/store/b2b/companies/:company_id/carts/:cart_id` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-methods` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-options/:option_id/calculate` |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-options` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/taxes` |
| GET, POST | `/store/b2b/companies/:company_id/carts` |
| GET | `/store/b2b/companies/:company_id/orders/:order_id` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/accept` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/cancel` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/decline` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/request` |
| GET | `/store/b2b/companies/:company_id/orders` |
| POST | `/store/b2b/companies/:company_id/payment-collections` |
| GET | `/store/b2b/companies/:company_id/product-variants/:variant_id` |
| GET | `/store/b2b/companies/:company_id/product-variants` |
| GET | `/store/b2b/companies/:company_id/products/:product_id` |
| GET | `/store/b2b/companies/:company_id/products` |
| POST | `/store/b2b/companies/:company_id/returns` |
| GET | `/store/b2b/companies/:company_id` |
| POST | `/store/b2b/companies/:company_id/shipping-options/:option_id/calculate` |
| GET, POST | `/store/b2b/me/companies` |
| GET | `/store/product-variants/:id` |
| GET | `/store/product-variants` |
| GET | `/store/products/:id` |
| GET | `/store/products` |
