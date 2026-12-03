import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "../modules/b2b-core";
import NativeModule from "@medusajs/medusa/customer";
const coreModule: any = CoreModule;
export default defineLink(
  { linkable: coreModule.linkable.b2bBuyer.id, field: "customer_id" },
  NativeModule.linkable.customer,
  { readOnly: true },
);
