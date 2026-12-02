import type { MedusaContainer } from "@medusajs/framework/types";
import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import {
  requireCompany,
  requireCart,
  selectCompanyCarts,
  pagination,
} from "@mantajs/core/workflows";
import type DepartmentService from "./modules/departments/service";
import { assertDepartmentAccess, departmentCartFilters } from "./access";
const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id as string | undefined;
const departments = (scope: MedusaContainer) =>
  scope.resolve<DepartmentService>("demo_departments");

export async function requireDepartment(
  scope: MedusaContainer,
  companyId: string,
  departmentId: string,
  customerId?: string,
) {
  const company = await requireCompany(scope, companyId, customerId);
  const department = await departments(scope).retrieveDepartment(departmentId);
  const buyers = await scope
    .resolve<any>("b2b_core")
    .listBuyers(
      { company_id: companyId, customer_id: customerId, active: true },
      { take: null },
    );
  const memberships = buyers.length
    ? await departments(scope).listDepartmentMembers(
        { department_id: departmentId, buyer_id: buyers.map((b: any) => b.id) },
        { take: null },
      )
    : [];
  assertDepartmentAccess(
    companyId,
    customerId!,
    department,
    buyers,
    memberships,
  );
  return { company, department };
}
export async function listDepartmentCarts(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  await requireDepartment(
    req.scope,
    req.params.company_id,
    req.params.department_id,
    actor(req),
  );
  const carts = await departments(req.scope).listDepartmentCarts(
    { department_id: req.params.department_id },
    { take: null, select: ["cart_id"] },
  );
  return res.json(
    carts.length
      ? await selectCompanyCarts(
          req.scope,
          req.params.company_id,
          req.query,
          departmentCartFilters(carts),
        )
      : { carts: [], count: 0, ...pagination(req.query) },
  );
}
export async function guardDepartmentCart(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  await requireCompany(req.scope, req.params.company_id, actor(req));
  const [binding] = await departments(req.scope).listDepartmentCarts(
    { cart_id: req.params.cart_id },
    { take: 1 },
  );
  if (!binding)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "This cart has no department attribution",
    );
  await requireDepartment(
    req.scope,
    req.params.company_id,
    binding.department_id,
    actor(req),
  );
  await requireCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id,
    actor(req),
  );
  return next();
}
