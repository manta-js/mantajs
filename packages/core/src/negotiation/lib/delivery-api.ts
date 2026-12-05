import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { listOfferDeliveries, requestOfferDelivery } from "./delivery";
export async function deliveryRequests(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  res.setHeader("Cache-Control", "private, no-store");
  const id = req.params.proposition_id ?? req.params.quote_id;
  if (req.method === "GET")
    return res.json({
      delivery_requests: await listOfferDeliveries(
        req.scope,
        req.params.company_id,
        id,
      ),
    });
  const result = await requestOfferDelivery(
    req.scope,
    req.params.company_id,
    id,
    req.body,
    req.headers["idempotency-key"],
  );
  return res
    .status(result.replayed ? 200 : 202)
    .json({ delivery_request: result.delivery_request });
}
