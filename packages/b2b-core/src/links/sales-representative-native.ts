import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "../modules/b2b-core";
import NativeModule from "@medusajs/medusa/user";
const coreModule: any = CoreModule;
export default defineLink(
  { linkable: coreModule.linkable.b2bSalesRepresentative.id, field: "user_id" },
  NativeModule.linkable.user,
  { readOnly: true },
);
