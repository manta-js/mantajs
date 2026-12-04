import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { core } from "../../../../../../lib/context";
import { prepareCompanyCartDraftWorkflow } from "../../../../../../workflows/company-cart-draft";
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const actor = (req as any).auth_context;
  if (actor?.actor_type !== "user" || !actor.actor_id)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Merchant authentication required",
    );
  const input = z
    .object({
      mode: z.enum(["copy", "transfer"]),
      customer_id: z.string().min(1).max(120).optional(),
      idempotency_key: z.string().min(1).max(120),
    })
    .strict()
    .safeParse(req.body);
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
  try {
    const { result } = await prepareCompanyCartDraftWorkflow(req.scope).run({
      input: {
        ...input.data,
        cart_id: req.params.id,
        company_id: binding.company_id,
        actor_id: actor.actor_id,
      },
    });
    return res.status(201).json(result);
  } catch (cause) {
    if (
      cause &&
      MedusaError.isMedusaError(cause) &&
      cause.code === "cart_draft_needs_recovery"
    ) {
      return res.status(409).json({
        type: cause.type,
        code: cause.code,
        message: "Draft preparation is incomplete and requires operator recovery. No additional draft was created. Retrying this action will not create a duplicate.",
      });
    }
    throw cause;
  }
}
