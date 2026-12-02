import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { core } from "../../../../../../lib/context";
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const input = z
    .object({
      offset: z.coerce.number().int().min(0).default(0),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    })
    .strict()
    .safeParse(req.query);
  if (!input.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, input.error.message);
  const [binding] = await core(req.scope).listCartContexts(
    { cart_id: req.params.id },
    { take: 1 },
  );
  if (!binding)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Company cart not found",
    );
  const [preparations, count] = await core(
    req.scope,
  ).listAndCountCartDraftPreparations(
    { cart_id: req.params.id, company_id: binding.company_id },
    {
      skip: input.data.offset,
      take: input.data.limit,
      order: { created_at: "DESC", id: "ASC" },
    },
  );
  return res.json({ preparations, count, ...input.data });
}
