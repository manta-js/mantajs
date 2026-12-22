# Shipped route inventory

For company-scoped Store requests, send the selected company ID in `X-Manta-Company-Id`.

[API reference](api.md) · [Native contracts](native-api.md)

Inventory of methods exported by plugin routes. Middleware checks on native routes are documented separately in the API reference. This list identifies available entries without claiming to prove their execution. The `:id` segments are parameters to replace. B2B mirrors of order flows, Buyers, price lists, promotions, commerce settings and native Customers/customer-group routes served by the plugin are inventoried in [Admin segmentation](segmentation.md).

| Method | Path | Contract |
| --- | --- | --- |
| POST | `/admin/orders/export` | [Native B2C export with persistent scoping](api.md) |
| POST | `/admin/customers/export` | [B2C Customer export and hook `customerDataExport`](segmentation.md#exports) |
| GET | `/admin/search` | [B2C global search](segmentation.md#global-search) |
| GET | `/admin/b2b/search` | [Company global search](segmentation.md#global-search) |
| DELETE | `/admin/b2b/companies/:company_id/addresses/:address_id` | [B2B API](api.md) |
| POST | `/admin/b2b/companies/:company_id/addresses/:address_id` | [B2B API](api.md) |
| GET | `/admin/b2b/companies/:company_id/addresses` | [B2B API](api.md) |
| POST | `/admin/b2b/companies/:company_id/addresses` | [B2B API](api.md) |
| GET | `/admin/b2b/companies/:company_id/billing-address` | [B2B API](api.md) |
| POST | `/admin/b2b/companies/:company_id/billing-address` | [B2B API](api.md) |
| DELETE | `/admin/b2b/companies/:company_id/buyers/:customer_id` | [B2B API](api.md) |
| GET | `/admin/b2b/companies/:company_id/buyers` | [B2B API](api.md) |
| POST | `/admin/b2b/companies/:company_id/buyers` | [B2B API](api.md) |
| GET | `/admin/b2b/companies/:company_id/orders` | [B2B API](api.md) |
| GET | `/admin/b2b/companies/:company_id` | [B2B API](api.md) |
| POST | `/admin/b2b/companies/:company_id` | [B2B API](api.md) |
| GET | `/admin/b2b/companies/filter-options` | [B2B API](api.md) |
| GET | `/admin/b2b/companies` | [B2B API](api.md) |
| POST | `/admin/b2b/companies` | [B2B API](api.md) |
| DELETE | `/admin/b2b/company-groups/:group_id/companies/:company_id` | [B2B API](api.md) |
| GET | `/admin/b2b/company-groups/:group_id/companies` | [B2B API](api.md) |
| POST | `/admin/b2b/company-groups/:group_id/companies` | [B2B API](api.md) |
| DELETE | `/admin/b2b/company-groups/:group_id` | [B2B API](api.md) |
| GET | `/admin/b2b/company-groups/:group_id` | [B2B API](api.md) |
| POST | `/admin/b2b/company-groups/:group_id` | [B2B API](api.md) |
| GET | `/admin/b2b/company-groups` | [B2B API](api.md) |
| POST | `/admin/b2b/company-groups` | [B2B API](api.md) |
| GET | `/admin/b2b/customers/:customer_id/companies` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/convert-to-order` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/confirm` | [B2B API](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit/items/:action_id` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/items/:action_id` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/items/item/:item_id` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/items` | [B2B API](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit/promotions` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/promotions` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/request` | [B2B API](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit` | [B2B API](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit/shipping-methods/:action_id` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/:action_id` | [B2B API](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit/shipping-methods/method/:method_id` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/method/:method_id` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods` | [B2B API](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id` | [B2B API](api.md) |
| GET | `/admin/b2b/draft-orders/:id` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders/:id` | [B2B API](api.md) |
| GET | `/admin/b2b/draft-orders` | [B2B API](api.md) |
| POST | `/admin/b2b/draft-orders` | [B2B API](api.md) |
| GET | `/admin/b2b/orders/:order_id/context` | [B2B API](api.md) |
| GET | `/admin/b2b/orders/:order_id` | [B2B API](api.md) |
| GET | `/admin/b2b/orders/export` | [B2B API](api.md) |
| POST | `/admin/b2b/orders/export` | [B2B API](api.md) |
| GET | `/admin/b2b/orders` | [B2B API](api.md) |
| POST | `/admin/b2b/orders` | [B2B API](api.md) |
| GET | `/admin/b2b/price-lists/:id/audience` | [B2B API](api.md) |
| POST | `/admin/b2b/price-lists/:id/audience` | [B2B API](api.md) |
| GET | `/admin/b2b/promotions/:id/audience` | [B2B API](api.md) |
| POST | `/admin/b2b/promotions/:id/audience` | [B2B API](api.md) |
| GET | `/store/b2b/addresses` | [B2B API](api.md) |
| POST | `/store/b2b/addresses` | [B2B API](api.md) |
| DELETE | `/store/b2b/addresses/:address_id` | [B2B API](api.md) |
| GET | `/store/b2b/addresses/:address_id` | [B2B API](api.md) |
| POST | `/store/b2b/addresses/:address_id` | [B2B API](api.md) |
| GET | `/store/b2b/admission-requests` | [B2B API](api.md) |
| POST | `/store/b2b/admission-requests` | [B2B API](api.md) |
| GET | `/store/b2b/admission-requests/:id` | [B2B API](api.md) |
| GET | `/store/b2b/admission-settings` | [B2B API](api.md) |
| POST | `/store/b2b/buyers/:customer_id/role` | [B2B API](api.md) |
| GET | `/store/b2b/carts` | [B2B API](api.md) |
| POST | `/store/b2b/carts` | [B2B API](api.md) |
| GET | `/store/b2b/carts/:cart_id` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/complete` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/customer` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/line-item-intents` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/line-items` | [B2B API](api.md) |
| DELETE | `/store/b2b/carts/:cart_id/line-items/:line_id` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/line-items/:line_id` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/payment-collections` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/payment-collections/:payment_collection_id/payment-sessions/:session_id` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/payment-sessions` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/payment-sessions/:session_id` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/promotions` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/shipping-methods` | [B2B API](api.md) |
| GET | `/store/b2b/carts/:cart_id/shipping-options` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/shipping-options/:option_id/calculate` | [B2B API](api.md) |
| POST | `/store/b2b/carts/:cart_id/taxes` | [B2B API](api.md) |
| GET | `/store/b2b/company` | [B2B API](api.md) |
| POST | `/store/b2b/company` | [B2B API](api.md) |
| GET | `/store/b2b/invitations` | [B2B API](api.md) |
| POST | `/store/b2b/invitations` | [B2B API](api.md) |
| POST | `/store/b2b/invitations/:invitation_id/retry` | [B2B API](api.md) |
| POST | `/store/b2b/invitations/:invitation_id/revoke` | [B2B API](api.md) |
| POST | `/store/b2b/invitations/accept` | [B2B API](api.md) |
| POST | `/store/b2b/invitations/claim` | [B2B API](api.md) |
| GET | `/store/b2b/me/companies` | [B2B API](api.md) |
| POST | `/store/b2b/me/companies` | [B2B API](api.md) |
| GET | `/store/b2b/members` | [B2B API](api.md) |
| GET | `/store/b2b/orders` | [B2B API](api.md) |
| GET | `/store/b2b/orders/:order_id` | [B2B API](api.md) |
| POST | `/store/b2b/orders/:order_id/transfer/accept` | [B2B API](api.md) |
| POST | `/store/b2b/orders/:order_id/transfer/cancel` | [B2B API](api.md) |
| POST | `/store/b2b/orders/:order_id/transfer/decline` | [B2B API](api.md) |
| POST | `/store/b2b/orders/:order_id/transfer/request` | [B2B API](api.md) |
| POST | `/store/b2b/payment-collections` | [B2B API](api.md) |
| GET | `/store/b2b/product-variants` | [B2B API](api.md) |
| GET | `/store/b2b/product-variants/:variant_id` | [B2B API](api.md) |
| GET | `/store/b2b/products` | [B2B API](api.md) |
| GET | `/store/b2b/products/:product_id` | [B2B API](api.md) |
| POST | `/store/b2b/returns` | [B2B API](api.md) |
| GET | `/store/b2b/search` | [B2B API](api.md) |
| POST | `/store/b2b/shipping-options/:option_id/calculate` | [B2B API](api.md) |
| GET | `/store/b2b/starter-capabilities` | [B2B API](api.md) |
| GET | `/store/product-variants/:id` | [Native B2C context](api.md) |
| GET | `/store/product-variants` | [Native B2C context](api.md) |
| GET | `/store/products/:id` | [Native B2C context](api.md) |
| GET | `/store/products` | [Native B2C context](api.md) |

Inventory: 102 operations. Every new entry must be added to contracts, examples and qualification recipes.
