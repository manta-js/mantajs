import { model } from "@medusajs/framework/utils";
export default model.define("consignment_stock_effect", {
  id: model.id({ prefix: "ceff" }).primaryKey(),
  effect_key: model.text().unique(),
  operation_id: model.text(),
  evidence: model.json(),
  applied: model.boolean().default(false),
});
