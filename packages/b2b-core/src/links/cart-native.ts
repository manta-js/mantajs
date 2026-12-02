import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "../modules/b2b-core";
import NativeModule from "@medusajs/medusa/cart";
const coreModule: any = CoreModule;
export default defineLink(
  { linkable: coreModule.linkable.b2bCartContext.id, field: "cart_id" },
  NativeModule.linkable.cart,
  { readOnly: true },
);
