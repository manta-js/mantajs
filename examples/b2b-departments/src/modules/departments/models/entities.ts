import { model } from "@medusajs/framework/utils";
export const Department = model.define("b2b_department", {
  id: model.id({ prefix: "dept" }).primaryKey(),
  company_id: model.text().index(),
  name: model.text(),
  members: model.hasMany(() => DepartmentMember, { mappedBy: "department" }),
  carts: model.hasMany(() => DepartmentCart, { mappedBy: "department" }),
});
export const DepartmentMember = model
  .define("b2b_department_member", {
    id: model.id({ prefix: "deptmem" }).primaryKey(),
    department: model.belongsTo(() => Department, {
      mappedBy: "members",
      foreignKeyName: "department_id",
    }),
    buyer_id: model.text().index(),
  })
  .indexes([{ on: ["department_id", "buyer_id"], unique: true }]);
export const DepartmentCart = model.define("b2b_department_cart", {
  id: model.id({ prefix: "deptcart" }).primaryKey(),
  department: model.belongsTo(() => Department, {
    mappedBy: "carts",
    foreignKeyName: "department_id",
  }),
  cart_context_id: model.text().unique(),
  cart_id: model.text().unique(),
});
