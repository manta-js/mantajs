import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "../modules/b2b-core";
import NativeModule from "@medusajs/medusa/order";
const coreModule: any = CoreModule;
export default defineLink(
  { linkable: coreModule.linkable.b2bOrderContext.id, field: "order_id" },
  NativeModule.linkable.order,
  { readOnly: true },
);
