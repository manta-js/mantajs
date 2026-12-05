import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import {
  readLinks,
  presentStore,
  lastSalesPeriod,
} from "../../../../lib/stores";
import { attachStoreWorkflow } from "../../../../workflows/attach-store";
import type { AttachStoreSchema } from "../../../middlewares";
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const links = await readLinks(req.scope, { is_consignment: true });
  const stores = await Promise.all(
    links
      .filter((l: any) => l.company && l.stock_location)
      .map(async (l: any) => ({
        ...presentStore(l),
        last_sales_period: await lastSalesPeriod(
          req.scope,
          l.stock_location_id,
        ),
      })),
  );
  res.json({ stores, count: stores.length });
}
export async function POST(
  req: AuthenticatedMedusaRequest<AttachStoreSchema>,
  res: MedusaResponse,
) {
  const { result } = await attachStoreWorkflow(req.scope).run({
    input: req.validatedBody,
  });
  res.json({ store: result });
}
