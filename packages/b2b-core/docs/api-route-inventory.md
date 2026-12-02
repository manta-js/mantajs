# HTTP route inventory

This inventory reconciles route files shipped by this package with the HTTP reference. Export counts include aliases; they do not prove middleware execution, schema coverage, archive installation or HTTP success. Authentication, bodies, errors and native guards remain in [API](api.md).

| Methods | Path | Delegation |
| --- | --- | --- |
| DELETE, GET, POST | `/admin/b2b/buyers/:id/addresses/:address_id` | `export { GET } from "@medusajs/medusa/api/admin/customers/[id]/addresses/[address_id]/route";` |
| GET, POST | `/admin/b2b/buyers/:id/addresses` | `export { GET } from "@medusajs/medusa/api/admin/customers/[id]/addresses/route";` |
| GET, POST | `/admin/b2b/buyers/:id` | `Application handler` |
| GET | `/admin/b2b/buyers` | `Application handler` |
| POST | `/admin/b2b/carts/:id/draft` | `Application handler` |
| GET | `/admin/b2b/carts/:id/draft-preparations` | `Application handler` |
| GET | `/admin/b2b/carts/:id` | `export { cartDetail as GET } from "../../../../../lib/admin-carts";` |
| GET | `/admin/b2b/carts` | `export { cartsCollection as GET } from "../../../../lib/admin-carts";` |
| POST | `/admin/b2b/claims/:id/cancel` | `export { POST } from "@medusajs/medusa/api/admin/claims/[id]/cancel/route";` |
| DELETE, POST | `/admin/b2b/claims/:id/claim-items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/claims/[id]/claim-items/[action_id]/route";` |
| POST | `/admin/b2b/claims/:id/claim-items` | `export { POST } from "@medusajs/medusa/api/admin/claims/[id]/claim-items/route";` |
| DELETE, POST | `/admin/b2b/claims/:id/inbound/items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/claims/[id]/inbound/items/[action_id]/route";` |
| POST | `/admin/b2b/claims/:id/inbound/items` | `export { POST } from "@medusajs/medusa/api/admin/claims/[id]/inbound/items/route";` |
| DELETE, POST | `/admin/b2b/claims/:id/inbound/shipping-method/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/claims/[id]/inbound/shipping-method/[action_id]/route";` |
| POST | `/admin/b2b/claims/:id/inbound/shipping-method` | `export { POST } from "@medusajs/medusa/api/admin/claims/[id]/inbound/shipping-method/route";` |
| DELETE, POST | `/admin/b2b/claims/:id/outbound/items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/claims/[id]/outbound/items/[action_id]/route";` |
| POST | `/admin/b2b/claims/:id/outbound/items` | `export { POST } from "@medusajs/medusa/api/admin/claims/[id]/outbound/items/route";` |
| DELETE, POST | `/admin/b2b/claims/:id/outbound/shipping-method/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/claims/[id]/outbound/shipping-method/[action_id]/route";` |
| POST | `/admin/b2b/claims/:id/outbound/shipping-method` | `export { POST } from "@medusajs/medusa/api/admin/claims/[id]/outbound/shipping-method/route";` |
| DELETE, POST | `/admin/b2b/claims/:id/request` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/claims/[id]/request/route";` |
| GET | `/admin/b2b/claims/:id` | `export { GET } from "@medusajs/medusa/api/admin/claims/[id]/route";` |
| GET, POST | `/admin/b2b/claims` | `export { GET, POST } from "@medusajs/medusa/api/admin/claims/route";` |
| DELETE, POST | `/admin/b2b/companies/:company_id/addresses/:address_id` | `export { address as POST, address as DELETE, } from "../../../../../../../lib/admin";` |
| GET, POST | `/admin/b2b/companies/:company_id/addresses` | `export { addresses as GET, addresses as POST, } from "../../../../../../lib/admin";` |
| GET, POST | `/admin/b2b/companies/:company_id/billing-address` | `export { billingAddress as GET, billingAddress as POST, } from "../../../../../../lib/admin";` |
| GET | `/admin/b2b/companies/:company_id/buyer-candidates` | `Application handler` |
| DELETE | `/admin/b2b/companies/:company_id/buyers/:customer_id` | `export { revoke as DELETE } from "../../../../../../../lib/admin";` |
| GET, POST | `/admin/b2b/companies/:company_id/buyers` | `export { buyers as GET, buyers as POST } from "../../../../../../lib/admin";` |
| GET | `/admin/b2b/companies/:company_id/orders` | `export { companyOrders as GET } from "../../../../../../lib/company-order-list";` |
| GET, POST | `/admin/b2b/companies/:company_id` | `export { company as GET, company as POST } from "../../../../../lib/admin";` |
| DELETE | `/admin/b2b/companies/:company_id/sales-representatives/:user_id` | `export { removeSalesRepresentative as DELETE } from "../../../../../../../lib/admin";` |
| GET, POST | `/admin/b2b/companies/:company_id/sales-representatives` | `export { salesRepresentatives as GET, salesRepresentatives as POST, } from "../../../../../../lib/admin";` |
| GET | `/admin/b2b/companies/filter-options` | `export { companyFilterOptions as GET } from "../../../../../lib/company-directory";` |
| GET, POST | `/admin/b2b/companies` | `export { companies as GET, companies as POST } from "../../../../lib/admin";` |
| DELETE | `/admin/b2b/company-groups/:group_id/companies/:company_id` | `export { removeGroupCompany as DELETE } from "../../../handlers";` |
| GET, POST | `/admin/b2b/company-groups/:group_id/companies` | `export { listGroupCompanies as GET, addGroupCompanies as POST, } from "../../handlers";` |
| DELETE, GET, POST | `/admin/b2b/company-groups/:group_id` | `export { getGroup as GET, updateGroup as POST, deleteGroup as DELETE, } from "../handlers";` |
| GET, POST | `/admin/b2b/company-groups` | `export { listGroups as GET, createGroup as POST } from "./handlers";` |
| GET | `/admin/b2b/customers/:customer_id/companies` | `Application handler` |
| POST | `/admin/b2b/draft-orders/:id/convert-to-order` | `Application handler` |
| POST | `/admin/b2b/draft-orders/:id/edit/confirm` | `Application handler` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/items/:action_id` | `Application handler` |
| POST | `/admin/b2b/draft-orders/:id/edit/items/item/:item_id` | `Application handler` |
| POST | `/admin/b2b/draft-orders/:id/edit/items` | `Application handler` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/promotions` | `Application handler` |
| POST | `/admin/b2b/draft-orders/:id/edit/request` | `Application handler` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit` | `Application handler` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/:action_id` | `Application handler` |
| DELETE, POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods/method/:method_id` | `Application handler` |
| POST | `/admin/b2b/draft-orders/:id/edit/shipping-methods` | `Application handler` |
| DELETE, GET, POST | `/admin/b2b/draft-orders/:id` | `Application handler` |
| GET, POST | `/admin/b2b/draft-orders` | `export { listCompanyDrafts as GET, createCompanyDraft as POST, } from "../../../../lib/drafts";` |
| POST | `/admin/b2b/exchanges/:id/cancel` | `export { POST } from "@medusajs/medusa/api/admin/exchanges/[id]/cancel/route";` |
| DELETE, POST | `/admin/b2b/exchanges/:id/inbound/items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/exchanges/[id]/inbound/items/[action_id]/route";` |
| POST | `/admin/b2b/exchanges/:id/inbound/items` | `export { POST } from "@medusajs/medusa/api/admin/exchanges/[id]/inbound/items/route";` |
| DELETE, POST | `/admin/b2b/exchanges/:id/inbound/shipping-method/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/exchanges/[id]/inbound/shipping-method/[action_id]/route";` |
| POST | `/admin/b2b/exchanges/:id/inbound/shipping-method` | `export { POST } from "@medusajs/medusa/api/admin/exchanges/[id]/inbound/shipping-method/route";` |
| DELETE, POST | `/admin/b2b/exchanges/:id/outbound/items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/exchanges/[id]/outbound/items/[action_id]/route";` |
| POST | `/admin/b2b/exchanges/:id/outbound/items` | `export { POST } from "@medusajs/medusa/api/admin/exchanges/[id]/outbound/items/route";` |
| DELETE, POST | `/admin/b2b/exchanges/:id/outbound/shipping-method/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/exchanges/[id]/outbound/shipping-method/[action_id]/route";` |
| POST | `/admin/b2b/exchanges/:id/outbound/shipping-method` | `export { POST } from "@medusajs/medusa/api/admin/exchanges/[id]/outbound/shipping-method/route";` |
| DELETE, POST | `/admin/b2b/exchanges/:id/request` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/exchanges/[id]/request/route";` |
| GET | `/admin/b2b/exchanges/:id` | `export { GET } from "@medusajs/medusa/api/admin/exchanges/[id]/route";` |
| GET, POST | `/admin/b2b/exchanges` | `export { GET, POST } from "@medusajs/medusa/api/admin/exchanges/route";` |
| POST | `/admin/b2b/fulfillments/:id/cancel` | `export { POST } from "@medusajs/medusa/api/admin/fulfillments/[id]/cancel/route";` |
| POST | `/admin/b2b/order-changes/:id` | `export { POST } from "@medusajs/medusa/api/admin/order-changes/[id]/route";` |
| POST | `/admin/b2b/order-edits/:id/confirm` | `export { POST } from "@medusajs/medusa/api/admin/order-edits/[id]/confirm/route";` |
| DELETE, POST | `/admin/b2b/order-edits/:id/items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/order-edits/[id]/items/[action_id]/route";` |
| POST | `/admin/b2b/order-edits/:id/items/item/:item_id` | `export { POST } from "@medusajs/medusa/api/admin/order-edits/[id]/items/item/[item_id]/route";` |
| POST | `/admin/b2b/order-edits/:id/items` | `export { POST } from "@medusajs/medusa/api/admin/order-edits/[id]/items/route";` |
| POST | `/admin/b2b/order-edits/:id/request` | `export { POST } from "@medusajs/medusa/api/admin/order-edits/[id]/request/route";` |
| DELETE | `/admin/b2b/order-edits/:id` | `export { DELETE } from "@medusajs/medusa/api/admin/order-edits/[id]/route";` |
| DELETE, POST | `/admin/b2b/order-edits/:id/shipping-method/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/order-edits/[id]/shipping-method/[action_id]/route";` |
| POST | `/admin/b2b/order-edits/:id/shipping-method` | `export { POST } from "@medusajs/medusa/api/admin/order-edits/[id]/shipping-method/route";` |
| POST | `/admin/b2b/order-edits` | `export { POST } from "@medusajs/medusa/api/admin/order-edits/route";` |
| POST | `/admin/b2b/orders/:id/archive` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/archive/route";` |
| POST | `/admin/b2b/orders/:id/cancel` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/cancel/route";` |
| GET | `/admin/b2b/orders/:id/changes` | `export { GET } from "@medusajs/medusa/api/admin/orders/[id]/changes/route";` |
| POST | `/admin/b2b/orders/:id/complete` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/complete/route";` |
| GET | `/admin/b2b/orders/:id/context` | `Application handler` |
| POST | `/admin/b2b/orders/:id/credit-lines` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/credit-lines/route";` |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/cancel` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/fulfillments/[fulfillment_id]/cancel/route";` |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/mark-as-delivered` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/fulfillments/[fulfillment_id]/mark-as-delivered/route";` |
| POST | `/admin/b2b/orders/:id/fulfillments/:fulfillment_id/shipments` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/fulfillments/[fulfillment_id]/shipments/route";` |
| POST | `/admin/b2b/orders/:id/fulfillments` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/fulfillments/route";` |
| GET | `/admin/b2b/orders/:id/line-items` | `export { GET } from "@medusajs/medusa/api/admin/orders/[id]/line-items/route";` |
| POST | `/admin/b2b/orders/:id/payment-sessions/authorize` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/payment-sessions/authorize/route";` |
| GET | `/admin/b2b/orders/:id/preview` | `export { GET } from "@medusajs/medusa/api/admin/orders/[id]/preview/route";` |
| GET, POST | `/admin/b2b/orders/:id` | `export { POST } from "@medusajs/medusa/api/admin/orders/[id]/route";` |
| GET | `/admin/b2b/orders/:id/shipping-options` | `export { GET } from "@medusajs/medusa/api/admin/orders/[id]/shipping-options/route";` |
| GET, POST | `/admin/b2b/orders/export` | `Application handler` |
| GET, POST | `/admin/b2b/orders` | `export { listB2BOrders as GET } from "../../../../lib/company-order-list";` |
| POST | `/admin/b2b/payment-collections/:id/mark-as-paid` | `export { POST } from "@medusajs/medusa/api/admin/payment-collections/[id]/mark-as-paid/route";` |
| POST | `/admin/b2b/payment-collections/:id/payment-sessions` | `export { POST } from "@medusajs/medusa/api/admin/payment-collections/[id]/payment-sessions/route";` |
| DELETE | `/admin/b2b/payment-collections/:id` | `export { DELETE } from "@medusajs/medusa/api/admin/payment-collections/[id]/route";` |
| POST | `/admin/b2b/payment-collections` | `export { POST } from "@medusajs/medusa/api/admin/payment-collections/route";` |
| POST | `/admin/b2b/payments/:id/capture` | `export { POST } from "@medusajs/medusa/api/admin/payments/[id]/capture/route";` |
| POST | `/admin/b2b/payments/:id/refund` | `export { POST } from "@medusajs/medusa/api/admin/payments/[id]/refund/route";` |
| GET | `/admin/b2b/payments/:id` | `export { GET } from "@medusajs/medusa/api/admin/payments/[id]/route";` |
| GET | `/admin/b2b/payments` | `export { GET } from "@medusajs/medusa/api/admin/payments/route";` |
| GET, POST | `/admin/b2b/price-lists/:id/audience` | `export { priceListAudience as GET, priceListAudience as POST, } from "../../../../../../lib/audiences";` |
| POST | `/admin/b2b/price-lists/:id/prices/batch` | `export { POST } from "@medusajs/medusa/api/admin/price-lists/[id]/prices/batch/route";` |
| GET | `/admin/b2b/price-lists/:id/prices` | `export { GET } from "@medusajs/medusa/api/admin/price-lists/[id]/prices/route";` |
| POST | `/admin/b2b/price-lists/:id/products` | `export { POST } from "@medusajs/medusa/api/admin/price-lists/[id]/products/route";` |
| DELETE, GET, POST | `/admin/b2b/price-lists/:id` | `export { GET, POST, DELETE } from "@medusajs/medusa/api/admin/price-lists/[id]/route";` |
| GET, POST | `/admin/b2b/price-lists` | `export { GET, POST } from "@medusajs/medusa/api/admin/price-lists/route";` |
| GET | `/admin/b2b/promotions/:id/:rule_type` | `export { GET } from "@medusajs/medusa/api/admin/promotions/[id]/[rule_type]/route";` |
| GET, POST | `/admin/b2b/promotions/:id/audience` | `export { promotionAudience as GET, promotionAudience as POST, } from "../../../../../../lib/audiences";` |
| POST | `/admin/b2b/promotions/:id/buy-rules/batch` | `export { POST } from "@medusajs/medusa/api/admin/promotions/[id]/buy-rules/batch/route";` |
| DELETE, GET, POST | `/admin/b2b/promotions/:id` | `export { GET, POST, DELETE } from "@medusajs/medusa/api/admin/promotions/[id]/route";` |
| POST | `/admin/b2b/promotions/:id/rules/batch` | `export { POST } from "@medusajs/medusa/api/admin/promotions/[id]/rules/batch/route";` |
| POST | `/admin/b2b/promotions/:id/target-rules/batch` | `export { POST } from "@medusajs/medusa/api/admin/promotions/[id]/target-rules/batch/route";` |
| GET, POST | `/admin/b2b/promotions` | `export { GET, POST } from "@medusajs/medusa/api/admin/promotions/route";` |
| DELETE, GET, POST | `/admin/b2b/reservations/:id` | `export { GET, POST, DELETE } from "@medusajs/medusa/api/admin/reservations/[id]/route";` |
| GET, POST | `/admin/b2b/reservations` | `export { GET, POST } from "@medusajs/medusa/api/admin/reservations/route";` |
| POST | `/admin/b2b/returns/:id/cancel` | `export { POST } from "@medusajs/medusa/api/admin/returns/[id]/cancel/route";` |
| DELETE, POST | `/admin/b2b/returns/:id/dismiss-items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/returns/[id]/dismiss-items/[action_id]/route";` |
| POST | `/admin/b2b/returns/:id/dismiss-items` | `export { POST } from "@medusajs/medusa/api/admin/returns/[id]/dismiss-items/route";` |
| POST | `/admin/b2b/returns/:id/receive/confirm` | `export { POST } from "@medusajs/medusa/api/admin/returns/[id]/receive/confirm/route";` |
| DELETE, POST | `/admin/b2b/returns/:id/receive` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/returns/[id]/receive/route";` |
| DELETE, POST | `/admin/b2b/returns/:id/receive-items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/returns/[id]/receive-items/[action_id]/route";` |
| POST | `/admin/b2b/returns/:id/receive-items` | `export { POST } from "@medusajs/medusa/api/admin/returns/[id]/receive-items/route";` |
| DELETE, POST | `/admin/b2b/returns/:id/request` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/returns/[id]/request/route";` |
| DELETE, POST | `/admin/b2b/returns/:id/request-items/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/returns/[id]/request-items/[action_id]/route";` |
| POST | `/admin/b2b/returns/:id/request-items` | `export { POST } from "@medusajs/medusa/api/admin/returns/[id]/request-items/route";` |
| GET, POST | `/admin/b2b/returns/:id` | `export { GET, POST } from "@medusajs/medusa/api/admin/returns/[id]/route";` |
| DELETE, POST | `/admin/b2b/returns/:id/shipping-method/:action_id` | `export { POST, DELETE } from "@medusajs/medusa/api/admin/returns/[id]/shipping-method/[action_id]/route";` |
| POST | `/admin/b2b/returns/:id/shipping-method` | `export { POST } from "@medusajs/medusa/api/admin/returns/[id]/shipping-method/route";` |
| GET, POST | `/admin/b2b/returns` | `export { GET, POST } from "@medusajs/medusa/api/admin/returns/route";` |
| GET | `/admin/b2b/search` | `Application handler` |
| GET, POST | `/admin/b2b/settings/commerce` | `Application handler` |
| POST | `/admin/customer-groups/:id/customers` | `Application handler` |
| DELETE, GET, POST | `/admin/customer-groups/:id` | `export { DELETE } from "@medusajs/medusa/api/admin/customer-groups/[id]/route";` |
| GET, POST | `/admin/customer-groups` | `Application handler` |
| DELETE, GET, POST | `/admin/customers/:id/addresses/:address_id` | `export { GET } from "@medusajs/medusa/api/admin/customers/[id]/addresses/[address_id]/route";` |
| GET, POST | `/admin/customers/:id/addresses` | `export { GET } from "@medusajs/medusa/api/admin/customers/[id]/addresses/route";` |
| POST | `/admin/customers/:id/customer-groups` | `Application handler` |
| DELETE, GET, POST | `/admin/customers/:id` | `export { DELETE } from "@medusajs/medusa/api/admin/customers/[id]/route";` |
| POST | `/admin/customers/export` | `Application handler` |
| GET, POST | `/admin/customers` | `export { POST } from "@medusajs/medusa/api/admin/customers/route";` |
| POST | `/admin/orders/export` | `Application handler` |
| GET | `/admin/search` | `Application handler` |
| DELETE, GET, POST | `/store/b2b/companies/:company_id/addresses/:address_id` | `export { companyAddress as GET, companyAddress as POST, companyAddress as DELETE, } from "../../../../../../../lib/store-parity";` |
| GET, POST | `/store/b2b/companies/:company_id/addresses` | `export { listCompanyAddresses as GET, createCompanyAddress as POST, } from "../../../../../../lib/store-parity";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/complete` | `export { complete as POST } from "../../../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/customer` | `export { attachCartCustomer as POST } from "../../../../../../../../lib/store-parity";` |
| DELETE, POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-items/:line_id` | `export { item as POST, item as DELETE, } from "../../../../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/line-items` | `export { addItem as POST } from "../../../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-collections/:payment_collection_id/payment-sessions/:session_id` | `export { updatePaymentSession as POST } from "../../../../../../../../../../../lib/store-parity";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-collections` | `export { createPaymentCollection as POST } from "../../../../../../../../lib/store-parity";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions/:session_id` | `export { updatePaymentSession as POST } from "../../../../../../../../../lib/store-parity";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions` | `export { payment as POST } from "../../../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/promotions` | `export { promotions as POST } from "../../../../../../../../lib/store";` |
| GET, POST | `/store/b2b/companies/:company_id/carts/:cart_id` | `export { cart as GET, cart as POST } from "../../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-methods` | `export { shipping as POST } from "../../../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-options/:option_id/calculate` | `export { calculateShippingOption as POST } from "../../../../../../../../../../lib/store-parity";` |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/shipping-options` | `export { shippingOptions as GET } from "../../../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/carts/:cart_id/taxes` | `export { taxes as POST } from "../../../../../../../../lib/store-parity";` |
| GET, POST | `/store/b2b/companies/:company_id/carts` | `export { createCart as POST, carts as GET } from "../../../../../../lib/store";` |
| GET | `/store/b2b/companies/:company_id/orders/:order_id` | `export { order as GET } from "../../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/accept` | `export { acceptTransfer as POST } from "../../../../../../../../../lib/store-parity";` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/cancel` | `export { cancelTransfer as POST } from "../../../../../../../../../lib/store-parity";` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/decline` | `export { declineTransfer as POST } from "../../../../../../../../../lib/store-parity";` |
| POST | `/store/b2b/companies/:company_id/orders/:order_id/transfer/request` | `export { requestTransfer as POST } from "../../../../../../../../../lib/store-parity";` |
| GET | `/store/b2b/companies/:company_id/orders` | `export { orders as GET } from "../../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/payment-collections` | `export { createPaymentCollection as POST } from "../../../../../../lib/store-parity";` |
| GET | `/store/b2b/companies/:company_id/product-variants/:variant_id` | `export { retrieveCompanyVariant as GET } from "../../../../../../../lib/company-catalog";` |
| GET | `/store/b2b/companies/:company_id/product-variants` | `export { listCompanyVariants as GET } from "../../../../../../lib/company-catalog";` |
| GET | `/store/b2b/companies/:company_id/products/:product_id` | `export { retrieveCompanyProduct as GET } from "../../../../../../../lib/company-catalog";` |
| GET | `/store/b2b/companies/:company_id/products` | `export { listCompanyProducts as GET } from "../../../../../../lib/company-catalog";` |
| POST | `/store/b2b/companies/:company_id/returns` | `export { createReturn as POST } from "../../../../../../lib/store-parity";` |
| GET | `/store/b2b/companies/:company_id` | `export { companyDetail as GET } from "../../../../../lib/store";` |
| POST | `/store/b2b/companies/:company_id/shipping-options/:option_id/calculate` | `export { calculateShippingOption as POST } from "../../../../../../../../lib/store-parity";` |
| GET, POST | `/store/b2b/me/companies` | `export { myCompanies as GET } from "../../../../../lib/store";` |
| GET | `/store/product-variants/:id` | `Application handler` |
| GET | `/store/product-variants` | `Application handler` |
| GET | `/store/products/:id` | `Application handler` |
| GET | `/store/products` | `Application handler` |

Total: 178 route files; 255 method/path exports. Middleware added to native routes is outside these counts.
