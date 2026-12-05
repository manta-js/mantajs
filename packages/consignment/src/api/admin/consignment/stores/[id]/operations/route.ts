import { queryCounts, presentCount } from "../../../../../../lib/counts";
import { queryReturns, presentReturn } from "../../../../../../lib/returns";
import { querySales, presentSales } from "../../../../../../lib/sales";
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { readStore } from "../../../../../../lib/stores";
import { queryRequests, presentRequest } from "../../../../../../lib/requests";
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  await readStore(req.scope, req.params.id);
  const requests = (
    await queryRequests(req.scope, { stock_location_id: req.params.id })
  ).map(presentRequest);
  const reports = (
    await querySales(req.scope, { stock_location_id: req.params.id })
  ).map(presentSales);
  const returns = (
    await queryReturns(req.scope, { stock_location_id: req.params.id })
  ).map(presentReturn);
  const counts = (
    await queryCounts(req.scope, { stock_location_id: req.params.id })
  ).map(presentCount);
  const operations = [
    ...counts,
    ...returns,
    ...requests.map((r) => ({ ...r, type: "request" })),
    ...reports,
  ].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  res.json({ requests, reports, operations, count: operations.length });
}
