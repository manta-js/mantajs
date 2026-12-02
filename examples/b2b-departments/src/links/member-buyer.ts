import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "@mantajs/core/modules/b2b-core";
import DepartmentModule from "../modules/departments";
const core: any = CoreModule;
const departments: any = DepartmentModule;
export default defineLink(
  { linkable: departments.linkable.b2bDepartmentMember.id, field: "buyer_id" },
  core.linkable.b2bBuyer,
  { readOnly: true },
);
