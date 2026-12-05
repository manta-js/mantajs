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
