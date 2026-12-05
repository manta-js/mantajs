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
