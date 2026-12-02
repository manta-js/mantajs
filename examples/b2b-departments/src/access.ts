import { MedusaError } from "@medusajs/framework/utils";

type Department = { id: string; company_id: string };
type Buyer = {
  id: string;
  company_id: string;
  customer_id: string;
  active: boolean;
};
type Membership = { department_id: string; buyer_id: string };
export function assertDepartmentAccess(
  companyId: string,
  customerId: string,
  department: Department,
  buyers: Buyer[],
  memberships: Membership[],
) {
  const active = new Set(
    buyers
      .filter(
        (b) =>
          b.active &&
          b.company_id === companyId &&
          b.customer_id === customerId,
      )
      .map((b) => b.id),
  );
  if (
    department.company_id !== companyId ||
    !memberships.some(
      (m) => m.department_id === department.id && active.has(m.buyer_id),
    )
  )
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Department access is not available",
    );
}
export function departmentCartFilters(carts: { cart_id: string }[]) {
  return { id: [...new Set(carts.map((cart) => cart.cart_id))] };
}
