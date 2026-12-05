import { randomUUID } from "node:crypto";
import * as native from "@medusajs/medusa/api/admin/draft-orders/[id]/convert-to-order/route";
import {
  companyDraftOperation,
  readCompanyDraft,
  validateCompanyDraftConversion,
} from "../../../../../../lib/drafts";
import {
  prepareSalesOrder,
  salesCapability,
} from "../../../../../../sales-scope";
const convert = companyDraftOperation(async (req, res) => {
  if (!salesCapability(req.scope)) {
    await validateCompanyDraftConversion(req.scope, req.params.id);
    return native.POST(req, res);
  }
  const draft = await readCompanyDraft(req.scope, req.params.id);
  await validateCompanyDraftConversion(req.scope, req.params.id);
  await prepareSalesOrder(
    req.scope,
    draft.id,
    draft.b2b_context.company_id,
    draft,
    { type: "user", id: (req as any).auth_context?.actor_id },
    { id: randomUUID(), replaceUncommitted: true },
  );
  let payload: any;
  let status = 200;
  // Native POST does not await res.json. Capture synchronously and publish only
  // after its workflow resolves; never hand it an asynchronous response shim.
  const proxy = Object.create(res);
  proxy.status = (value: number) => {
    status = value;
    return proxy;
  };
  proxy.json = (value: any) => {
    payload = value;
    return proxy;
  };
  await native.POST(req, proxy);
  return res.status(status).json(payload);
});

export const POST = convert;
