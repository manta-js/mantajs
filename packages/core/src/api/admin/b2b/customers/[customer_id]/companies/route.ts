import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { core } from "../../../../../../lib/context";
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await req.scope
    .resolve(Modules.CUSTOMER)
    .retrieveCustomer(req.params.customer_id);
  const buyers = await core(req.scope).listBuyers(
    { customer_id: req.params.customer_id, active: true },
    { take: null },
  );
  const companies = buyers.length
    ? await core(req.scope).listCompanies(
        { id: buyers.map((b) => b.company_id) },
        { take: null },
      )
    : [];
  return res.json({ companies, buyers });
}
