import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, remoteQueryObjectFromString } from "@medusajs/framework/utils";
import { b2bConfirmReturnReceiveWorkflow } from "../../../../../../../workflows/company-confirm-return-receive";

/** Native validation/RBAC and guardB2BOrderFlowResource still run on this prefix. */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { result } = await b2bConfirmReturnReceiveWorkflow(req.scope).run({
    input: { return_id: req.params.id, confirmed_by: req.auth_context.actor_id },
  });
  const remoteQuery = req.scope.resolve(ContainerRegistrationKeys.REMOTE_QUERY);
  const [orderReturn] = await remoteQuery(remoteQueryObjectFromString({
    entryPoint: "return",
    variables: { id: req.params.id, filters: { ...req.filterableFields } },
    fields: req.queryConfig.fields,
  }));
  res.json({ order_preview: result, return: orderReturn });
}
