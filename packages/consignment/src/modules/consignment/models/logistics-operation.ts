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
