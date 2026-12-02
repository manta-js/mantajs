import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { updateCustomerGroupsWorkflow } from "@medusajs/medusa/core-flows";
import { refetchCustomerGroup } from "@medusajs/medusa/api/admin/customer-groups/helpers";
import { refetchB2CCustomerGroup } from "../../../../lib/native-segmentation";

/** Native customer group detail; expanded members are B2C customers only. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const customerGroup = await refetchB2CCustomerGroup(
    req.scope,
    req.params.id,
    req.queryConfig.fields,
  );
  if (!customerGroup)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Customer group with id: ${req.params.id} not found`,
    );
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({ customer_group: customerGroup });
}

/** Native update; the response expands B2C members only. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!(await refetchCustomerGroup(req.params.id, req.scope, ["id"])))
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Customer group with id "${req.params.id}" not found`,
    );
  await updateCustomerGroupsWorkflow(req.scope).run({
    input: { selector: { id: req.params.id }, update: req.validatedBody as any },
  });
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({
    customer_group: await refetchB2CCustomerGroup(
      req.scope,
      req.params.id,
      req.queryConfig.fields,
    ),
  });
}

/** Native handler: the deletion response carries no member. */
export { DELETE } from "@medusajs/medusa/api/admin/customer-groups/[id]/route";
