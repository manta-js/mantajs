import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "../modules/b2b-core";
import NativeModule from "@medusajs/medusa/customer";
const coreModule: any = CoreModule;
export default defineLink(
  { linkable: NativeModule.linkable.customer, field: "id" },
  {
    ...coreModule.linkable.b2bBuyer.id,
    primaryKey: "customer_id",
    alias: "b2b_buyers",
  },
  { readOnly: true, isList: true },
);
