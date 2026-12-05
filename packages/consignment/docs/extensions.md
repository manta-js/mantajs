# Extensions and package entry points

Package `@b2b/consignment` exports the following runtime map. Do not invent a root export or use workspace aliases; import only a subpath resolved by this map and present in the built archive. Wildcards expose implementation paths, not a blanket compatibility promise. Prefer documented workflows/provider contracts over raw model writes or HTTP-handler invocation. The `.medusa/server` layout is compiled package content, not a directory available before plugin build.

```json
{
  "./package.json": "./package.json",
  "./workflows": "./.medusa/server/src/workflows/index.js",
  "./*": "./.medusa/server/src/*.js",
  "./admin": {
    "import": "./.medusa/server/src/admin/index.mjs",
    "require": "./.medusa/server/src/admin/index.js",
    "default": "./.medusa/server/src/admin/index.js"
  },
  "./modules/consignment": "./.medusa/server/src/modules/consignment/index.js",
  "./.medusa/server/src/modules/*": "./.medusa/server/src/modules/*/index.js"
}
```


## Preferred composition

```ts
import { attachStoreWorkflow, createRequestWorkflow, requestActionWorkflow } from "@b2b/consignment/workflows"
// scope and merchant actor must come from a trusted authenticated request.
const { result } = await attachStoreWorkflow(scope).run({ input: { company_id: companyId, stock_location_id: locationId } })
```

Use exported workflow `.run({input})` rather than writing custom stock rows. Creation/action input types and actual exported workflow names are listed below. `actor_id` is trusted merchant identity, never request JSON. Preserve current company/location links, native item/store locks and immutable actor/audit snapshots. Logistics, sales, returns and counts orchestrate native modules through public services; custom effect/logistics helpers are implementation recovery primitives, not a stock API. No custom public hooks/events or provider options are promised.

## Source symbol inventory

Every named export below is reachable only through a matching compiled export subpath. HTTP handlers, schema helpers, raw services and recovery internals are listed for exhaustiveness, **not** recommended extension APIs. Migration classes, model declarations and remote-link defaults are implementation details; models/links are catalogued in [data](data.md). Type declarations follow the built archive; inferred/`any` signatures retain their source limits.

| Source subpath | Named exports |
| --- | --- |
| `lib/count-input` | `CreateCountSchema`, `CreateCountSchema`, `ExplainCountSchema`, `ExplainCountSchema` |
| `lib/counts` | `queryCounts`, `presentCount`, `readCount`, `assertCountable` |
| `lib/inventory-mapping` | `mapConsignmentLines` |
| `lib/logistics` | `invalidLogistics`, `graph`, `warehouses`, `nativeLevel`, `fulfillmentFields`, `correlatedFulfillment` |
| `lib/native-stock-coordinator` | `NativeStockCoordinator`, `coordinateNativeLevels`, `coordinateNativeOrderFulfillment` |
| `lib/request-input` | `CreateRequestSchema`, `CreateRequestSchema`, `EmptyActionSchema`, `RejectRequestSchema`, `RejectRequestSchema` |
| `lib/requests` | `requestFields`, `queryRequests`, `actorName`, `presentRequest`, `readRequest` |
| `lib/return-shipping` | `validateReturnShippingOption`, `returnShippingOption` |
| `lib/returns` | `queryReturns`, `presentReturn`, `readReturn` |
| `lib/sales-input` | `CreateSalesSchema`, `CreateSalesSchema` |
| `lib/sales` | `salesFields`, `querySales`, `presentSales`, `readSales`, `assertSalesPeriodAfterValidatedCounts`, `correlatedSalesOrder` |
| `lib/stores` | `readLinks`, `presentStore`, `readStore`, `readStock`, `lastSalesPeriod` |
| `workflows/attach-store` | `AttachStoreInput`, `consignmentAttachStoreWorkflow as attachStoreWorkflow` |
| `workflows/counts` | `consignmentCreateCountWorkflow as createStockCountWorkflow`, `consignmentValidateCountWorkflow as validateStockCountWorkflow`, `consignmentExplainCountWorkflow as explainStockCountWorkflow` |
| `workflows/index` | `attachStoreWorkflow`, `./requests`, `./logistics`, `./sales`, `./returns`, `./return-logistics`, `./counts` |
| `workflows/logistics` | `LogisticsInput`, `consignmentLogisticsWorkflow` |
| `workflows/requests` | `CreateInput`, `ActionInput`, `consignmentCreateRequestWorkflow as createRequestWorkflow`, `consignmentRequestActionWorkflow as requestActionWorkflow` |
| `workflows/return-logistics` | `ReturnLogisticsInput`, `consignmentReturnLogisticsWorkflow` |
| `workflows/returns` | `consignmentCreateReturnWorkflow as createReturnWorkflow` |
| `workflows/sales-delivery` | `recordSalesDelivery` |
| `workflows/sales` | `consignmentCreateSalesWorkflow as createSalesReportWorkflow`, `consignmentValidateSalesWorkflow as validateSalesReportWorkflow` |
| `workflows/stock-effects` | `inventoryFingerprint`, `applyStockEffect` |
| `modules/consignment/index` | `CONSIGNMENT_MODULE`, `default` |
| `modules/consignment/service` | `ConsignmentService`, `default` |

## Input schemas and types

These source-derived declarations specify validation bounds and type names. Implementation imports are shown as declaration context; consumer imports use the package subpaths above.

### lib/request-input.ts

```ts
import { z } from "@medusajs/framework/zod";
export const CreateRequestSchema = z
  .object({
    stock_location_id: z.string().trim().min(1).max(200),
    operation_key: z.string().uuid(),
    lines: z
      .array(
        z
          .object({
            variant_id: z.string().trim().min(1).max(200),
            quantity: z.number().int().positive().max(2147483647),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type CreateRequestSchema = z.infer<typeof CreateRequestSchema>;
export const EmptyActionSchema = z.object({}).strict();
export const RejectRequestSchema = z
  .object({ reason: z.string().trim().min(1).max(2000) })
  .strict();
export type RejectRequestSchema = z.infer<typeof RejectRequestSchema>;
```

### lib/sales-input.ts

```ts
import { z } from "@medusajs/framework/zod";
import { CreateRequestSchema } from "./request-input";
// Inclusive UTC calendar days. Persist midnight at both endpoints; end includes its whole day.
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      !Number.isNaN(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
    "Use a real UTC date",
  );
export const CreateSalesSchema = CreateRequestSchema.extend({
  period_start: day,
  period_end: day,
})
  .strict()
  .refine(
    (s) => s.period_start <= s.period_end,
    "Period start must not follow period end",
  );
export type CreateSalesSchema = z.infer<typeof CreateSalesSchema>;
```

### lib/count-input.ts

```ts
import { z } from "@medusajs/framework/zod";
export const CreateCountSchema = z
  .object({
    stock_location_id: z.string().min(1).max(200),
    operation_key: z.string().min(1).max(200),
    lines: z
      .array(
        z
          .object({
            variant_id: z.string().min(1),
            counted: z.number().int().min(0).max(2147483647),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type CreateCountSchema = z.infer<typeof CreateCountSchema>;
export const ExplainCountSchema = z
  .object({ reason: z.string().trim().min(1).max(2000) })
  .strict();
export type ExplainCountSchema = z.infer<typeof ExplainCountSchema>;
```

### workflows/index.ts

```ts
export { attachStoreWorkflow } from "./attach-store";

export * from "./requests";

export * from "./logistics";

export * from "./sales";

export * from "./returns";
export * from "./return-logistics";

export * from "./counts";
```

## Workflow input declarations

`attach-store.ts`

```ts
export type AttachStoreInput = {
  company_id: string;
  stock_location_id: string;
};
```

`logistics.ts`

```ts
export type LogisticsInput = {
  id: string;
  action: "prepare" | "ship" | "receive";
  actor_id: string;
  source_location_id?: string;
};
```

`requests.ts`

```ts
export type CreateInput = {
  stock_location_id: string;
  operation_key: string;
  lines: { variant_id: string; quantity: number }[];
  actor_id: string;
};
```

`requests.ts`

```ts
export type ActionInput = {
  id: string;
  action: "submit" | "approve" | "reject" | "cancel";
  actor_id: string;
  reason?: string;
};
```

`return-logistics.ts`

```ts
export type ReturnLogisticsInput = {
  id: string;
  action: "prepare" | "ship" | "receive";
  actor_id: string;
  target_location_id?: string;
};
```

## Function parameter signatures

These signatures are transcribed from the exported source functions and provider methods. Return values are described by the preferred contracts above and the API/model reference; inference-only internals have no stable return-type promise. Parameter types imported by the source refer to native Medusa types or declarations in that subpath.

### `lib/counts.ts`

```ts
queryCounts(container: any, filters: any = {})

presentCount(r: any)

readCount(container: any, id: string)

assertCountable(
  container: any,
  store: string,
  own?: string,
)
```

### `lib/inventory-mapping.ts`

```ts
mapConsignmentLines(container: any, lines: any[])
```

### `lib/logistics.ts`

```ts
graph(
  container: any,
  entity: string,
  fields: string[],
  filters: any = {},
  pagination: any = { take: 1000 },
)

warehouses(container: any)

nativeLevel(
  container: any,
  inventory_item_id: string,
  location_id: string,
)

correlatedFulfillment(
  container: any,
  source: string,
  key: string,
)
```

### `lib/native-stock-coordinator.ts`

```ts
execute(
    keys: string | string[],
    job: () => Promise<any>,
    args?: any,
    sharedContext?: any,
  )

response(res: any, next: () => void)

coordinateNativeLevels(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
)

coordinateNativeOrderFulfillment(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
)
```

### `lib/requests.ts`

```ts
queryRequests(
  container: MedusaContainer,
  filters: Record<string, unknown>,
)

actorName(actor: any)

presentRequest(row: any)

readRequest(container: MedusaContainer, id: string)
```

### `lib/return-shipping.ts`

```ts
validateReturnShippingOption(container: any, id: string)

returnShippingOption(container: any)
```

### `lib/returns.ts`

```ts
queryReturns(container: any, filters: any = {})

presentReturn(row: any)

readReturn(container: any, id: string)
```

### `lib/sales.ts`

```ts
querySales(container: any, filters: any = {})

presentSales(r: any)

readSales(container: any, id: string)

assertSalesPeriodAfterValidatedCounts(
  container: any,
  store: string,
  start: Date,
)

correlatedSalesOrder(container: any, key: string)
```

### `lib/stores.ts`

```ts
readLinks(
  container: MedusaContainer,
  filters: Record<string, unknown> = {},
)

presentStore(row: any)

readStore(container: MedusaContainer, id: string)

readStock(container: MedusaContainer, id: string)

lastSalesPeriod(container: MedusaContainer, id: string)
```

### `workflows/sales-delivery.ts`

```ts
recordSalesDelivery(
  container: MedusaContainer,
  report: any,
  orderId: string,
  actorId: string,
)
```

### `workflows/stock-effects.ts`

```ts
applyStockEffect(
  container: any,
  service: ConsignmentService,
  input: {
    key: string;
    operation_id: string;
    item: string;
    location: string;
    delta: number;
    reservedAllowance?: number;
  },
)
```

Sales creation input is `CreateSalesSchema & {actor_id:string}`; validate input is `{id:string,actor_id:string}`. Count creation input is `CreateCountSchema & {actor_id:string}`; validation is `{id:string,actor_id:string}`; explanation adds `reason:string`. Returns use `CreateRequestSchema & {actor_id:string}`. Workflow results are presented Request/Report/Return/Count records as returned by the corresponding HTTP endpoint, not bare Inventory levels.
