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
