import { requireCompany } from "@mantajs/core/workflows";
import {
  ContainerRegistrationKeys,
  QueryContext,
  MedusaError,
} from "@medusajs/framework/utils";
import { contexts, fixture } from "../../../../lib/starter";
export async function GET(req: any, res: any) {
  const { companies } = await contexts(req);
  const c = companies.find(
    (c) => c.id === req.query.company_id && c.professional && c.approved,
  );
  if (!c)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Professional company required",
    );
  await requireCompany(req.scope, c.id, req.auth_context?.actor_id);
  const f = fixture();
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "product",
      fields: ["id", "variants.id", "variants.calculated_price.*"],
      filters: {
        status: "published",
        sales_channels: { id: c.sales_channel_id },
      },
      context: {
        variants: {
          calculated_price: QueryContext({
            currency_code: "eur",
            region_id: f.region_id,
            commerce_type: "b2c",
            customer: { groups: [] },
          }),
        },
      },
    });
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    prices: data.flatMap((p: any) =>
      p.variants.map((v: any) => ({
        variant_id: v.id,
        amount: v.calculated_price?.calculated_amount,
        currency_code: "eur",
        tax_inclusive: false,
      })),
    ),
    label: "Prix public de référence HT",
  });
}
