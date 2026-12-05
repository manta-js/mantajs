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
