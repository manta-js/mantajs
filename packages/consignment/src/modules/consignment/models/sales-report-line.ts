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
