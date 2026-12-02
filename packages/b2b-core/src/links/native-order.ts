import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "../modules/b2b-core";
import NativeModule from "@medusajs/medusa/order";
const coreModule: any = CoreModule;
export default defineLink(
  { linkable: NativeModule.linkable.order, field: "id" },
  {
    ...coreModule.linkable.b2bOrderContext.id,
    primaryKey: "order_id",
    alias: "b2b_context",
  },
  { readOnly: true },
);
