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
