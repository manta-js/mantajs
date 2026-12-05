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
