# Inventaire des routes livrées

[Référence API](api.md) · [Contrats natifs](native-api.md)

Inventaire des méthodes exportées par les routes du plugin. Les contrôles des middlewares sur les routes natives sont décrits séparément dans la référence API. Cette liste indique les entrées présentes, sans prétendre prouver leur exécution. Les variantes `:id` sont des paramètres à remplacer. Les miroirs B2B des flux de commande, Buyers, listes de prix, promotions, le réglage commerce et les routes natives Customers et groupes de clients servies par le plugin sont inventoriés dans [Admin segmentation](segmentation.md).

| Méthode | Chemin | Contrat |
| --- | --- | --- |
| POST | `/admin/orders/export` | [Export natif B2C à périmètre durable](api.md) |
| POST | `/admin/customers/export` | [Export Customers B2C et hook `customerDataExport`](segmentation.md#exports) |
| GET | `/admin/search` | [Recherche globale B2C](segmentation.md#global-search) |
| GET | `/admin/b2b/search` | [Recherche globale Company](segmentation.md#global-search) |
| DELETE | `/admin/b2b/companies/:company_id/addresses/:address_id` | [API B2B](api.md) |
| POST | `/admin/b2b/companies/:company_id/addresses/:address_id` | [API B2B](api.md) |
| GET | `/admin/b2b/companies/:company_id/addresses` | [API B2B](api.md) |
| POST | `/admin/b2b/companies/:company_id/addresses` | [API B2B](api.md) |
| GET | `/admin/b2b/companies/:company_id/billing-address` | [API B2B](api.md) |
| POST | `/admin/b2b/companies/:company_id/billing-address` | [API B2B](api.md) |
| DELETE | `/admin/b2b/companies/:company_id/buyers/:customer_id` | [API B2B](api.md) |
| GET | `/admin/b2b/companies/:company_id/buyers` | [API B2B](api.md) |
| POST | `/admin/b2b/companies/:company_id/buyers` | [API B2B](api.md) |
| GET | `/admin/b2b/companies/:company_id/orders` | [API B2B](api.md) |
| GET | `/admin/b2b/companies/:company_id` | [API B2B](api.md) |
| POST | `/admin/b2b/companies/:company_id` | [API B2B](api.md) |
| DELETE | `/admin/b2b/companies/:company_id/sales-representatives/:user_id` | [API B2B](api.md) |
| GET | `/admin/b2b/companies/:company_id/sales-representatives` | [API B2B](api.md) |
| POST | `/admin/b2b/companies/:company_id/sales-representatives` | [API B2B](api.md) |
| GET | `/admin/b2b/companies/filter-options` | [API B2B](api.md) |
| GET | `/admin/b2b/companies` | [API B2B](api.md) |
| POST | `/admin/b2b/companies` | [API B2B](api.md) |
| DELETE | `/admin/b2b/company-groups/:group_id/companies/:company_id` | [API B2B](api.md) |
| GET | `/admin/b2b/company-groups/:group_id/companies` | [API B2B](api.md) |
| POST | `/admin/b2b/company-groups/:group_id/companies` | [API B2B](api.md) |
| DELETE | `/admin/b2b/company-groups/:group_id` | [API B2B](api.md) |
| GET | `/admin/b2b/company-groups/:group_id` | [API B2B](api.md) |
| POST | `/admin/b2b/company-groups/:group_id` | [API B2B](api.md) |
| GET | `/admin/b2b/company-groups` | [API B2B](api.md) |
| POST | `/admin/b2b/company-groups` | [API B2B](api.md) |
| GET | `/admin/b2b/customers/:customer_id/companies` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/convert-to-order` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/confirm` | [API B2B](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit/items/:action_id` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/items/:action_id` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/items/item/:item_id` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/items` | [API B2B](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit/promotions` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/promotions` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/request` | [API B2B](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit` | [API B2B](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit/shipping-methods/:action_id` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/:action_id` | [API B2B](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id/edit/shipping-methods/method/:method_id` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/method/:method_id` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods` | [API B2B](api.md) |
| DELETE | `/admin/b2b/draft-orders/:id` | [API B2B](api.md) |
| GET | `/admin/b2b/draft-orders/:id` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders/:id` | [API B2B](api.md) |
| GET | `/admin/b2b/draft-orders` | [API B2B](api.md) |
| POST | `/admin/b2b/draft-orders` | [API B2B](api.md) |
| GET | `/admin/b2b/orders/:order_id/context` | [API B2B](api.md) |
| GET | `/admin/b2b/orders/:order_id` | [API B2B](api.md) |
| GET | `/admin/b2b/orders/export` | [API B2B](api.md) |
| POST | `/admin/b2b/orders/export` | [API B2B](api.md) |
| GET | `/admin/b2b/orders` | [API B2B](api.md) |
| POST | `/admin/b2b/orders` | [API B2B](api.md) |
| GET | `/admin/b2b/price-lists/:id/audience` | [API B2B](api.md) |
| POST | `/admin/b2b/price-lists/:id/audience` | [API B2B](api.md) |
| GET | `/admin/b2b/promotions/:id/audience` | [API B2B](api.md) |
| POST | `/admin/b2b/promotions/:id/audience` | [API B2B](api.md) |
| DELETE | `/store/b2b/companies/:company_id/addresses/:address_id` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/addresses/:address_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/addresses/:address_id` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/addresses` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/addresses` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/complete` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/customer` | [API B2B](api.md) |
| DELETE | `/store/b2b/companies/:company_id/carts/:cart_id/line-items/:line_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-items/:line_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-items` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-collections/:payment_collection_id/payment-sessions/:session_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-collections` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions/:session_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/promotions` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-methods` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-options/:option_id/calculate` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-options` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/taxes` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/carts` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/carts` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/orders/:order_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/accept` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/cancel` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/decline` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/request` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/orders` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/payment-collections` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/product-variants/:variant_id` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/product-variants` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/products/:product_id` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id/products` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/returns` | [API B2B](api.md) |
| GET | `/store/b2b/companies/:company_id` | [API B2B](api.md) |
| POST | `/store/b2b/companies/:company_id/shipping-options/:option_id/calculate` | [API B2B](api.md) |
| GET | `/store/b2b/me/companies` | [API B2B](api.md) |
| POST | `/store/b2b/me/companies` | [API B2B](api.md) |
| GET | `/store/product-variants/:id` | [Contexte natif B2C](api.md) |
| GET | `/store/product-variants` | [Contexte natif B2C](api.md) |
| GET | `/store/products/:id` | [Contexte natif B2C](api.md) |
| GET | `/store/products` | [Contexte natif B2C](api.md) |

Inventaire : 102 opérations. Toute nouvelle entrée doit rejoindre les contrats, exemples et recettes de qualification.
