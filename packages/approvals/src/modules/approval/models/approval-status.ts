// Adapted from medusajs/b2b-starter 4fbf7f5c (MIT, Copyright 2024 Medusa).
import { model } from "@medusajs/framework/utils";
export const ApprovalStatus = model.define("approval_status", {
 id:model.id({prefix:"apprstat"}).primaryKey(),cart_id:model.text().nullable(),resource_type:model.enum(["cart","draft_order"]).default("cart"),resource_id:model.text(),
 status:model.enum(["pending","approved","rejected","invalidated"]),
});
