import { model } from "@medusajs/framework/utils";
export const WeightRateCard = model.define("weight_rate_card", {
  id: model.id({ prefix: "wrc" }).primaryKey(),
  name: model.text(),
  active_version_id: model.text().nullable(),
  archived: model.boolean().default(false),
});
export const WeightRateVersion = model.define("weight_rate_version", {
  id: model.id({ prefix: "wrv" }).primaryKey(),
  rate_card_id: model.text().index(),
  tariff: model.json(),
  published_at: model.dateTime().nullable(),
});
