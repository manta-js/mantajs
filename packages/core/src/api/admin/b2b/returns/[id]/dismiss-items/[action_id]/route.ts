import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  remoteQueryObjectFromString,
} from "@medusajs/framework/utils";
import { removeItemReceiveReturnActionWorkflow } from "@medusajs/medusa/core-flows";
import { POST as nativePOST } from "@medusajs/medusa/api/admin/returns/[id]/dismiss-items/[action_id]/route";
import { withCompanyReturnLock } from "../../../../../../../lib/company-return-lock";

export const POST = withCompanyReturnLock(nativePOST);

/** Company scope and permissions are enforced by guardB2BOrderFlowResource. */
export const DELETE = withCompanyReturnLock(async (req: MedusaRequest, res: MedusaResponse) => {
  const { id, action_id } = req.params;
  const { result: orderPreview } = await removeItemReceiveReturnActionWorkflow(
    req.scope,
  ).run({ input: { return_id: id, action_id } });
  const remoteQuery = req.scope.resolve(ContainerRegistrationKeys.REMOTE_QUERY);
  const [orderReturn] = await remoteQuery(
    remoteQueryObjectFromString({
      entryPoint: "return",
      variables: { id, filters: { ...req.filterableFields } },
      fields: req.queryConfig.fields,
    }),
  );
  res.json({ order_preview: orderPreview, return: orderReturn });
});
