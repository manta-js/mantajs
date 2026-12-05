# Data, ownership and invariants

Request, SalesReport, Return and StockCount have unique operation keys and canonical fingerprints, company/location and actor snapshots; their line children cascade when parents are deleted. Requests preserve decision/approval facts. Counts preserve audit instant, expected/counted/variance and explanation; migration constraints/triggers protect these facts. StockEffect unique effect keys plus native level metadata receipts support recovery; LogisticsOperation unique operation/request/return correlation freezes mapping, never a current-stock/transit balance. Remote links join company/location, actors, variants, orders and fulfillments; the link constraint enforces one current company per deposit store.

Back up these facts together with referenced native resources. Plugin removal is not a financial/inventory reversal. Personal/actor/company names and audit identifiers may be personal data; the host defines lawful retention and deletion, which must preserve required financial/audit evidence. No automatic purge policy is shipped.

## consignment-request-line

Declaration from `src/modules/consignment/models/consignment-request-line.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
import ConsignmentRequest from "./consignment-request";
const ConsignmentRequestLine = model
  .define("consignment_request_line", {
    id: model.id({ prefix: "crline" }).primaryKey(),
    variant_id: model.text(),
    quantity: model.number(),
    position: model.number(),
    request: model.belongsTo(() => ConsignmentRequest, { mappedBy: "lines" }),
  })
  .indexes([{ on: ["request_id", "variant_id"], unique: true }]);
export default ConsignmentRequestLine;
```

## consignment-request

Declaration from `src/modules/consignment/models/consignment-request.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
import ConsignmentRequestLine from "./consignment-request-line";
const ConsignmentRequest = model
  .define("consignment_request", {
    id: model.id({ prefix: "creq" }).primaryKey(),
    operation_key: model.text().unique(),
    fingerprint: model.text(),
    company_id: model.text(),
    stock_location_id: model.text(),
    creator_id: model.text(),
    status: model
      .enum(["draft", "submitted", "approved", "rejected", "cancelled"])
      .default("draft"),
    submitted_at: model.dateTime().nullable(),
    decision_actor_id: model.text().nullable(),
    decision_at: model.dateTime().nullable(),
    rejection_reason: model.text().nullable(),
    approval_snapshot: model.json().nullable(),
    cancelled_at: model.dateTime().nullable(),
    cancelled_by: model.text().nullable(),
    lines: model.hasMany(() => ConsignmentRequestLine, { mappedBy: "request" }),
  })
  .cascades({ delete: ["lines"] });
export default ConsignmentRequest;
```

## consignment-return-line

Declaration from `src/modules/consignment/models/consignment-return-line.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
import ConsignmentReturn from "./consignment-return";
const ConsignmentReturnLine = model
  .define("consignment_return_line", {
    id: model.id({ prefix: "crtline" }).primaryKey(),
    variant_id: model.text(),
    quantity: model.number(),
    position: model.number(),
    return: model.belongsTo(() => ConsignmentReturn, { mappedBy: "lines" }),
  })
  .indexes([{ on: ["return_id", "variant_id"], unique: true }]);
export default ConsignmentReturnLine;
```

## consignment-return

Declaration from `src/modules/consignment/models/consignment-return.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
import ConsignmentReturnLine from "./consignment-return-line";
const ConsignmentReturn = model
  .define("consignment_return", {
    id: model.id({ prefix: "cret" }).primaryKey(),
    operation_key: model.text().unique(),
    fingerprint: model.text(),
    company_id: model.text(),
    stock_location_id: model.text(),
    creator_id: model.text(),
    snapshot: model.json(),
    lines: model.hasMany(() => ConsignmentReturnLine, { mappedBy: "return" }),
  })
  .cascades({ delete: ["lines"] });
export default ConsignmentReturn;
```

## logistics-operation

Declaration from `src/modules/consignment/models/logistics-operation.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
// Recovery facts and frozen mapping; never a current-stock balance or logistics status.
export default model.define("consignment_logistics_operation", {
  id: model.id({ prefix: "clog" }).primaryKey(),
  operation_key: model.text().unique(),
  request_id: model.text().unique().nullable(),
  return_id: model.text().unique().nullable(),
  actor_id: model.text(),
  plan: model.json(),
});
```

## sales-report-line

Declaration from `src/modules/consignment/models/sales-report-line.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
import SalesReport from "./sales-report";
export default model
  .define("consignment_sales_report_line", {
    id: model.id({ prefix: "csline" }).primaryKey(),
    variant_id: model.text(),
    quantity: model.number(),
    position: model.number(),
    report: model.belongsTo(() => SalesReport, { mappedBy: "lines" }),
  })
  .indexes([{ on: ["report_id", "variant_id"], unique: true }]);
```

## sales-report

Declaration from `src/modules/consignment/models/sales-report.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
import SalesReportLine from "./sales-report-line";
export default model
  .define("consignment_sales_report", {
    id: model.id({ prefix: "csale" }).primaryKey(),
    operation_key: model.text().unique(),
    fingerprint: model.text(),
    stock_location_id: model.text(),
    company_id: model.text(),
    declarant_id: model.text(),
    period_start: model.dateTime(),
    period_end: model.dateTime(),
    declared_at: model.dateTime(),
    status: model.enum(["draft", "validated"]).default("draft"),
    validated_at: model.dateTime().nullable(),
    snapshot: model.json(),
    plan: model.json().nullable(),
    lines: model.hasMany(() => SalesReportLine, { mappedBy: "report" }),
  })
  .cascades({ delete: ["lines"] });
```

## stock-count-line

Declaration from `src/modules/consignment/models/stock-count-line.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
import ConsignmentStockCount from "./stock-count";
export default model
  .define("consignment_stock_count_line", {
    id: model.id({ prefix: "cctline" }).primaryKey(),
    variant_id: model.text(),
    inventory_item_id: model.text(),
    expected: model.number(),
    counted: model.number(),
    variance: model.number(),
    position: model.number(),
    inventory_snapshot: model.text(),
    count: model.belongsTo(() => ConsignmentStockCount, { mappedBy: "lines" }),
  })
  .indexes([{ on: ["count_id", "variant_id"], unique: true }]);
```

## stock-count

Declaration from `src/modules/consignment/models/stock-count.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
import ConsignmentStockCountLine from "./stock-count-line";
const ConsignmentStockCount = model
  .define("consignment_stock_count", {
    id: model.id({ prefix: "ccount" }).primaryKey(),
    operation_key: model.text().unique(),
    fingerprint: model.text(),
    company_id: model.text(),
    stock_location_id: model.text(),
    creator_id: model.text(),
    snapshot: model.json(),
    counted_at: model.dateTime(),
    status: model.enum(["draft", "to_reconcile", "resolved"]).default("draft"),
    validation_started_at: model.dateTime().nullable(),
    validated_at: model.dateTime().nullable(),
    validation_actor: model.json().nullable(),
    explanation: model.json().nullable(),
    lines: model.hasMany(() => ConsignmentStockCountLine, {
      mappedBy: "count",
    }),
  })
  .cascades({ delete: ["lines"] });
export default ConsignmentStockCount;
```

## stock-effect

Declaration from `src/modules/consignment/models/stock-effect.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
export default model.define("consignment_stock_effect", {
  id: model.id({ prefix: "ceff" }).primaryKey(),
  effect_key: model.text().unique(),
  operation_id: model.text(),
  evidence: model.json(),
  applied: model.boolean().default(false),
});
```

## Native links

- `src/links/company-stock-location.ts`
- `src/links/count-company.ts`
- `src/links/count-creator.ts`
- `src/links/count-line-variant.ts`
- `src/links/count-location.ts`
- `src/links/request-company.ts`
- `src/links/request-creator.ts`
- `src/links/request-decision-actor.ts`
- `src/links/request-fulfillment.ts`
- `src/links/request-line-variant.ts`
- `src/links/request-location.ts`
- `src/links/return-company.ts`
- `src/links/return-creator.ts`
- `src/links/return-fulfillment.ts`
- `src/links/return-line-variant.ts`
- `src/links/return-location.ts`
- `src/links/sales-company.ts`
- `src/links/sales-declarant.ts`
- `src/links/sales-location.ts`
- `src/links/sales-order.ts`
- `src/links/sales-variant.ts`
