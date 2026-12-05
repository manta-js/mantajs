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
