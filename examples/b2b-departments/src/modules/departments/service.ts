import { MedusaService, defineJoinerConfig } from "@medusajs/framework/utils";
import { Department, DepartmentMember, DepartmentCart } from "./models";
export default class DepartmentService extends MedusaService({
  Department,
  DepartmentMember,
  DepartmentCart,
}) {
  __joinerConfig() {
    return defineJoinerConfig("demo_departments", {
      models: [Department, DepartmentMember, DepartmentCart],
      alias: [
        {
          name: ["b2b_department", "b2b_departments"],
          entity: "B2bDepartment",
          args: { methodSuffix: "Departments" },
        },
        {
          name: ["b2b_department_member", "b2b_department_members"],
          entity: "B2bDepartmentMember",
          args: { methodSuffix: "DepartmentMembers" },
        },
        {
          name: ["b2b_department_cart", "b2b_department_carts"],
          entity: "B2bDepartmentCart",
          args: { methodSuffix: "DepartmentCarts" },
        },
      ],
    });
  }
}
