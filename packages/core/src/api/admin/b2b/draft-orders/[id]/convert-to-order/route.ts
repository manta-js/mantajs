import * as native from "@medusajs/medusa/api/admin/draft-orders/[id]/convert-to-order/route";
import { companyDraftOperation } from "../../../../../../lib/drafts";
import { validateCompanyDraftConversion } from "../../../../../../lib/drafts";
export const POST = companyDraftOperation(async (req, res) => {
  await validateCompanyDraftConversion(req.scope, req.params.id);
  return native.POST(req, res);
});
