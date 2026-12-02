import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import { createCartWorkflow } from "@medusajs/medusa/core-flows";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { companyAddresses } from "@mantajs/core/workflows";
import { getCart } from "@mantajs/core/steps";
import type DepartmentService from "../modules/departments/service";
import { requireDepartment } from "../handlers";
type Input = {
  company_id: string;
  department_id: string;
  customer_id: string;
  region_id: string;
  sales_channel_id: string;
  address_id?: string;
};
const prepare = createStep(
  "example-department-cart-input",
  async (input: Input, { container }) => {
    const { company } = await requireDepartment(
      container,
      input.company_id,
      input.department_id,
      input.customer_id,
    );
    const region = await container
      .resolve(Modules.REGION)
      .retrieveRegion(input.region_id);
    if (region.currency_code !== company.currency_code)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Company currency and region differ",
      );
    const customer = await container
      .resolve(Modules.CUSTOMER)
      .retrieveCustomer(input.customer_id);
    const context = { company_id: company.id, customer_id: customer.id };
    return new StepResponse({
      region_id: region.id,
      sales_channel_id: input.sales_channel_id,
      customer_id: customer.id,
      email: customer.email,
      ...(await companyAddresses(container, company.id, input.address_id)),
      metadata: { b2b_context: context },
      additional_data: { b2b: context },
    });
  },
);
const attach = createStep(
  "example-attach-department-cart",
  async (input: Input & { cart_id: string }, { container }) => {
    const [context] = await container
      .resolve<any>("b2b_core")
      .listCartContexts({
        company_id: input.company_id,
        cart_id: input.cart_id,
      });
    if (!context)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Company cart attribution is missing",
      );
    const service = container.resolve<DepartmentService>("demo_departments");
    const binding = await service.createDepartmentCarts({
      department_id: input.department_id,
      cart_id: input.cart_id,
      cart_context_id: context.id,
    });
    return new StepResponse({ id: input.cart_id }, binding.id);
  },
  async (id: string | undefined, { container }) => {
    if (id)
      await container
        .resolve<DepartmentService>("demo_departments")
        .deleteDepartmentCarts(id);
  },
);
export const createDepartmentCartWorkflow = createWorkflow(
  { name: "example-create-department-cart", store: true },
  (input: Input) => {
    const prepared = prepare(input);
    const cart = createCartWorkflow.runAsStep({ input: prepared });
    const linked = attach(
      transform({ input, cart }, ({ input, cart }) => ({
        ...input,
        cart_id: cart.id,
      })),
    );
    return new WorkflowResponse(linked);
  },
);
export async function createDepartmentCart(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const schema = z
    .object({
      region_id: z.string().min(1),
      sales_channel_id: z.string().min(1),
      address_id: z.string().min(1).optional(),
    })
    .strict();
  const parsed = schema.safeParse(req.body);
  if (!parsed.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message);
  const channels =
    (req as any).publishable_key_context?.sales_channel_ids || [];
  if (!channels.includes(parsed.data.sales_channel_id))
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Sales channel not available",
    );
  const { result } = await createDepartmentCartWorkflow(req.scope).run({
    input: {
      ...parsed.data,
      company_id: req.params.company_id,
      department_id: req.params.department_id,
      customer_id: (req as any).auth_context?.actor_id,
    },
  });
  return res.status(201).json({ cart: await getCart(req.scope, result.id) });
}
