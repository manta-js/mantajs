// Adapted from medusajs/b2b-starter 4fbf7f5c (MIT, Copyright 2024 Medusa).
import { model } from "@medusajs/framework/utils";
export const Approval = model.define("approval", {
 id:model.id({prefix:"appr"}).primaryKey(), cart_id:model.text().nullable(),resource_type:model.enum(["cart","draft_order"]).default("cart"),resource_id:model.text(),
 type:model.enum(["admin","sales_manager"]),status:model.enum(["pending","approved","rejected","invalidated"]),
 created_by:model.text(),handled_by:model.text().nullable(),company_id:model.text(),buyer_id:model.text(),
 consumed_order_id:model.text().nullable(),data:model.json(),
});
