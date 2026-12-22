import { model } from "@medusajs/framework/utils";

export const DeliveryRequest = model.define("b2b_offer_delivery_request", {
  id: model.id({ prefix: "bodr" }).primaryKey(),
  company_id: model.text().index(),
  proposition_id: model.text().index(),
  revision: model.number(),
  channel: model.enum(["email"]),
  request_key: model.text().unique(),
  native_key: model.text().unique(),
  state: model
    .enum(["pending", "submitted", "failed", "superseded", "requires_review"])
    .default("pending"),
  notification_id: model.text().nullable(),
  last_error: model.text().nullable(),
  submitted_at: model.dateTime().nullable(),
});
