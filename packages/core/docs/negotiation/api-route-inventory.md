# HTTP route inventory

This inventory identifies source route exports and their owning package; it does not prove middleware execution, schema coverage, archive installation or HTTP success. Authentication, inputs, errors and native guards remain in [API](api.md). Core 1.0.4 candidate provides the shared backend. Dedicated business collection routes are supplied by their installed facade. A capability never grants actor permissions.

| Methods | Path | Owner |
| --- | --- | --- |
| GET, POST | `/admin/b2b/companies/:company_id/cart-transfers` | Core |
| GET | `/admin/b2b/companies/:company_id/cart-transfers/:transfer_id` | Core |
| GET | `/admin/b2b/companies/:company_id/carts/:cart_id/transfer-preview` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/propositions` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id` | Core |
| POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/cancel` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/delivery-requests` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/documents` | Core |
| GET | `/admin/b2b/companies/:company_id/propositions/:proposition_id/documents/:document_id/download` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/follow-up` | Core |
| GET | `/admin/b2b/companies/:company_id/propositions/:proposition_id/follow-up/journal` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/messages` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/notes` | Core |
| POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/publish` | Core |
| POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/reject` | Core |
| POST | `/admin/b2b/companies/:company_id/propositions/:proposition_id/withdraw` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/quotes` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/quotes/:quote_id` | Core |
| POST | `/admin/b2b/companies/:company_id/quotes/:quote_id/cancel` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/quotes/:quote_id/delivery-requests` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/quotes/:quote_id/follow-up` | Core |
| GET | `/admin/b2b/companies/:company_id/quotes/:quote_id/follow-up/journal` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/quotes/:quote_id/messages` | Core |
| GET, POST | `/admin/b2b/companies/:company_id/quotes/:quote_id/notes` | Core |
| POST | `/admin/b2b/companies/:company_id/quotes/:quote_id/publish` | Core |
| POST | `/admin/b2b/companies/:company_id/quotes/:quote_id/reject` | Core |
| POST | `/admin/b2b/companies/:company_id/quotes/:quote_id/withdraw` | Core |
| GET, POST | `/admin/b2b/draft-orders/:id/proposal` | Core |
| GET, POST | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id` | Core |
| POST, DELETE | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit` | Core |
| POST | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/confirm` | Core |
| POST | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/items` | Core |
| POST, DELETE | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/items/:action_id` | Core |
| POST | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/items/item/:item_id` | Core |
| POST, DELETE | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/promotions` | Core |
| POST | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/request` | Core |
| POST | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/shipping-methods` | Core |
| POST, DELETE | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/shipping-methods/:action_id` | Core |
| POST, DELETE | `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:id/edit/shipping-methods/method/:method_id` | Core |
| GET | `/admin/b2b/negotiations/:negotiation_id/native/orders/:id` | Core |
| GET | `/admin/b2b/negotiations/:negotiation_id/native/orders/:id/changes` | Core |
| GET | `/admin/b2b/negotiations/:negotiation_id/native/orders/:id/preview` | Core |
| GET | `/admin/b2b/negotiations/:negotiation_id/native/orders/:id/shipping-options` | Core |
| GET | `/admin/b2b/quote-requests` | Quotation |
| GET | `/admin/b2b/quote-requests/:id` | Quotation |
| GET | `/admin/b2b/quote-requests/:id/print` | Quotation |
| GET, POST | `/admin/b2b/quote-settings` | Core |
| GET | `/admin/b2b/sales-proposals` | Sales Proposals |
| GET | `/admin/b2b/sales-proposals/:id` | Sales Proposals |
| GET | `/admin/b2b/sales-proposals/:id/print` | Sales Proposals |
| POST | `/store/b2b/companies/:company_id/cart-transfers` | Core |
| GET | `/store/b2b/companies/:company_id/cart-transfers/:transfer_id` | Core |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/transfer-preview` | Core |
| GET | `/store/b2b/companies/:company_id/propositions` | Core |
| GET | `/store/b2b/companies/:company_id/propositions/:proposition_id` | Core |
| POST | `/store/b2b/companies/:company_id/propositions/:proposition_id/cancel` | Core |
| POST | `/store/b2b/companies/:company_id/propositions/:proposition_id/confirm` | Core |
| GET | `/store/b2b/companies/:company_id/propositions/:proposition_id/documents` | Core |
| GET | `/store/b2b/companies/:company_id/propositions/:proposition_id/documents/:document_id/download` | Core |
| POST | `/store/b2b/companies/:company_id/propositions/:proposition_id/request-change` | Core |
| GET, POST | `/store/b2b/companies/:company_id/quotes` | Core |
| GET | `/store/b2b/companies/:company_id/quotes/:quote_id` | Core |
| POST | `/store/b2b/companies/:company_id/quotes/:quote_id/cancel` | Core |
| POST | `/store/b2b/companies/:company_id/quotes/:quote_id/confirm` | Core |
| GET, POST | `/store/b2b/companies/:company_id/quotes/:quote_id/messages` | Core |
| POST | `/store/b2b/companies/:company_id/quotes/:quote_id/reject` | Core |
| POST | `/store/b2b/companies/:company_id/quotes/:quote_id/request-change` | Core |
| GET | `/store/b2b/quote-settings` | Core |
