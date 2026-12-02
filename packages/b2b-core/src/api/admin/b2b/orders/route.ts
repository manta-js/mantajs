import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { body } from "../../../../lib/admin";
import { readCompanyOrder } from "../../../../steps/company-resources";
import { createCompanyOrderWorkflow } from "../../../../workflows/company-order";
const id = z.string().min(1).max(100);
export { listB2BOrders as GET } from "../../../../lib/company-order-list";
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const input = body(
    z
      .object({
        company_id: id,
        region_id: id,
        sales_channel_id: id,
        customer_id: id.optional(),
        email: z.string().trim().email(),
        shipping_phone: z.string().trim().min(1).max(100).optional(),
        shipping_address_id: id.optional(),
        items: z
          .array(
            z
              .object({
                variant_id: id,
                quantity: z.number().int().min(1).max(10000),
              })
              .strict(),
          )
          .min(1)
          .max(100),
      })
      .strict(),
    req,
  );
  const { result } = await createCompanyOrderWorkflow(req.scope).run({
    input: {
      ...input,
      actor_id: (req as any).auth_context?.actor_id,
      origin: "admin",
    },
  });
  return res.status(201).json({
    order: await readCompanyOrder(req.scope, input.company_id, result.id),
  });
}
