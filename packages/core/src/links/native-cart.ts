import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "../modules/b2b-core";
import NativeModule from "@medusajs/medusa/cart";
const coreModule: any = CoreModule;
export default defineLink(
  { linkable: NativeModule.linkable.cart, field: "id" },
  {
    ...coreModule.linkable.b2bCartContext.id,
    primaryKey: "cart_id",
    alias: "b2b_context",
  },
  { readOnly: true },
);
