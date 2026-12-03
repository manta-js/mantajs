# Delegated native contracts

[B2B API](api.md) · [Inventory](routes.md) · [Compatibility](compatibility.md)

Core delegates the operations described here to Medusa controllers/workflows from the pinned version. This page provides useful request and response shapes for offline use; that version's types and validators remain authoritative for additional native fields. An upgrade requires comparing these schemas and rerunning the examples. Delegation preserves every Company check described in the [API reference](api.md).

## Catalog

Company products/product-variants paths reuse native list/detail middleware. `fields` selects/expands permitted fields, `limit`/`offset` paginate, and `order` controls sorting. The native contract retains its limits and defaults, which differ from the Core Page helper's. Explicitly send `limit=20&offset=0` for a portable integration. `region_id`, `sales_channel_id` and `cart_id?` add the Company constraints explained in the [API reference](api.md).

Products: common selectors are `id`, `handle`, `q`, `collection_id`, `category_id`, `type_id`, `tag_id`, `sales_channel_id`, with multiple values encoded using native query syntax. Variants retain their native filters, including `id`, `product_id`, `sku`. Price selections depend on the region and requested fields. Do not assume every internal relation can be exposed: the guard rejects sensitive commerce expansions. List responses are `{products/variants,count,limit,offset}`; details are `{product}` / `{variant}`. A product detail does not establish that it can be sold or that checkout will succeed.

## Payment, shipping and contact

| Schema / call | Body | Response |
| --- | --- | --- |
| Create collection | `{cart_id:string}`, optional if already in the URL | `{payment_collection,cart}`; creates the collection if absent. |
| Update session | Required `{client_data:Record<string,unknown>}` | `{cart,payment_collection}`. The session ID is checked against the cart. |
| Calculate shipping | `{cart_id:string,data?:Record<string,unknown>}` | `{shipping_option}` with `calculated_price`, `amount`, `is_tax_inclusive`. Cart ID is optional in the body if present in the URL. |
| Attach Customer to cart | Native StoreUpdateCartCustomer schema, with no freely chosen target identity; send `{}` for the basic flow | `{cart}`. The authenticated Customer becomes the native contact; the explicit email and historical creator remain distinct. |

Session creation accepts `{provider_id,data?}`; fields in data/client_data depend on the provider. An application must never ask the client for a server secret. Receiving a PSP's client token/secret follows its native contract and security requirements.

## Store return

The body of `POST C/returns` is strict at the top level:

```ts
type ReturnInput = {
  order_id: string;
  items: { id: string; quantity: number; reason_id?: string | null; note?: string | null }[];
  return_shipping: { option_id: string; price?: number };
  note?: string | null;
  receive_now?: boolean;
  location_id?: string | null;
};
```

`items.id` values identify native Order lines, with quantity ≥1. The native workflow checks the effective rules for returnable quantity, location, shipping and receipt. The response is `{return}`. The Company check runs before invocation. `receive_now` triggers a native receipt effect; a Buyer portal intended to allow requests only must add its business policy rather than blindly exposing every native field.

## Order contact transfer

Request accepts `{description?:string,update_order_email?:boolean}`, accept/decline accept a nonempty `{token:string}`, and cancel accepts `{}`. The response is `{order}`. The native workflow manages the token and its lifecycle. Acceptance also checks that the active target belongs to the Company. A Customer transfer never transfers the order to another Company.

## Draft editing schemas

The paths below are relative to `E=/admin/b2b/draft-orders/:id/edit`. The controller checks the B2B attribution before calling the native operation. Every field below is optional unless marked required. `nullish` accepts an absent value or null. Numbers are validated by the native schema and workflow; do not apply Buyer line constraints to a merchant Draft line.

| Call | Relevant body |
| --- | --- |
| POST `E`, DELETE `E`, POST `E/request`, POST `E/confirm` | `{}`; actor parameters come from authentication. |
| POST `E/items` | `{items:[{variant_id?,title?,quantity,unit_price?,compare_at_unit_price?,internal_note?,allow_backorder?,metadata?}]}`; items and numeric quantity are required; each line requires variant_id or title. Prices and note are nullish; metadata is an optional object. |
| POST `E/items/:action_id` | `{quantity,unit_price?,compare_at_unit_price?,internal_note?}`; quantity required; prices nullish. |
| DELETE `E/items/:action_id` | `{}`. |
| POST `E/items/item/:item_id` | `{quantity,unit_price?,compare_at_unit_price?,internal_note?,metadata?}`; quantity required, prices/metadata nullish. |
| POST/DELETE `E/promotions` | Required `{promo_codes:string[]}`. |
| POST `E/shipping-methods` | `{shipping_option_id,custom_amount?,description?,internal_note?,metadata?}`; option required. |
| POST `E/shipping-methods/:action_id` | `{shipping_option_id,custom_amount?,description?,internal_note?,metadata?}`; option required; other values nullish. |
| DELETE `E/shipping-methods/:action_id` | `{}`. |
| POST `E/shipping-methods/method/:method_id` | `{shipping_option_id?,custom_amount?,internal_note?}`; note nullish. |
| DELETE `E/shipping-methods/method/:method_id` | `{}`. |

Edit operations generally return `{draft_order_preview}`; the preview describes an edit in progress, not a converted order. Deleting a Draft returns the native envelope `{id,object,deleted}`; conversion returns `{order}`. B2B create/read/update operations return `{draft_order}` as described in the [API reference](api.md).

The native Draft detail also reads the Draft with `sdk.admin.order.retrieve` and the Order preview. For an attributed Company Draft, these GET/HEAD reads go through `/admin/b2b/orders/:id` and its sub-resources; POST and DELETE there return 404, and all Draft writes stay on `/admin/b2b/draft-orders`. The same applies to B2B order flows: a creation through `POST /admin/b2b/{returns,claims,exchanges,order-edits,payment-collections}` naming the Draft returns 404, and a Draft's records under `/admin/b2b/{returns,claims,exchanges,order-changes,payments,payment-collections,fulfillments}/:id` remain readable through GET/HEAD but return 404 for every other method. See [Admin segmentation](segmentation.md).

## Generic workflow execution

`POST /admin/workflows-executions/:workflow_id/run` and the `steps/success`/`steps/failure` continuations return 403 for two exact lists: the suite's policy workflows (Core's `b2b-*`, `company-bank-cart`, `bank-complete-cart`, `b2b-confirm-proposition`, `consignment-*`) and every native workflow registered by `createWorkflow` in the pinned Medusa 2.23.1 graph (349 IDs in the static registry, including Cloud/migration scripts; carts, tax lines, reservations, shipments, links, Drafts, orders and flows). These primitives do not apply segmentation: use their dedicated Admin routes. The native registry is generated and reviewed (`src/lib/native-workflow-ids.ts`); a Medusa upgrade requires regenerating it. Only `import-products` and `import-products-as-chunks` remain executable through the generic runner for native product import. Another ID remains executable only if its actual SDK registration has no schedule; its plugin owns its HTTP policy. The schedule check preserves the decoded ID's case; static lists are compared case-insensitively. A `job-` prefix alone does not establish a scheduled task. A backend call to `workflow(container).run()` is not filtered: the application route or adapter exposing it must apply the Company or personal scope itself. Reads through `GET /admin/workflows-executions[/:id]` remain cross-space Admin access. Protection policy and extension responsibilities: [Admin segmentation](segmentation.md#generic-workflow-http-runner).

## Reservations

`/admin/reservations` excludes reservations on Company order lines, whether attributed or pending placement, from lists and returns 404 for their details, updates and deletions. `POST /admin/reservations` returns 404 for a Company `line_item_id`. Reservations without a line or on a personal order retain native behavior.

Lifecycle: create the Company Draft → begin `POST E` → edit items/shipping/promotions → request `POST E/request` → confirm `POST E/confirm` → convert `POST /admin/b2b/draft-orders/:id/convert-to-order`. Native state constraints may refuse an already executed or inconsistent step; reread the Draft/preview before retrying. `DELETE E` cancels the edit, not necessarily the draft Order itself.

Draft GET retains `fields` and native list filters: `id`, `q`, region, channel, Customer, `created_at/updated_at` dates with native operators, `limit/offset/order`, plus `company_id` for the B2B scope. The native list default is 50; explicitly send `limit/offset` and follow count. For a detail, Medusa normalizes starred fields; do not pass a raw HTTP expansion directly to Query in an extension.

## Native exports

POST `/admin/b2b/orders/export` is the native Orders export with an intersection of Company IDs and Drafts excluded. Native filters and query selection are validated before the call. Export is asynchronous: 202 with `transaction_id`, then a notification and file through the application's Notification/File providers. GET on this path is a separate contract: paginated JSON without file generation.

POST `/admin/orders/export` exports personal orders. POST `/admin/customers/export` replaces the native workflow with `b2b-export-scoped-customers`: B2C Customers, personal `orders` only, body `{format?: "csv" | "json", batch_size?}` and 202 response `{transaction_id}`. Columns added to the native `customerDataExport` hook must also be registered on `exportScopedCustomersWorkflow.hooks.customerDataExport`; see [Admin segmentation](segmentation.md#exports).

The worker, recipient-accessible storage and download URL confidentiality must be configured and tested in the target application. A file generated with a local provider does not establish secure production delivery.
