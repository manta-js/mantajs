import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "../modules/b2b-core";
import NativeModule from "@medusajs/medusa/user";
const coreModule: any = CoreModule;
export default defineLink(
  { linkable: NativeModule.linkable.user, field: "id" },
  {
    ...coreModule.linkable.b2bSalesRepresentative.id,
    primaryKey: "user_id",
    alias: "b2b_sales_representatives",
  },
  { readOnly: true, isList: true },
);
