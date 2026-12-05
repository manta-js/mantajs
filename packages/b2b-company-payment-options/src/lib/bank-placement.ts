import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import CoreModule, { B2B_CORE } from "@mantajs/core/modules/b2b-core";
import { requireCompany } from "@mantajs/core/workflows";

type CoreService = InstanceType<typeof CoreModule.service>;
export type BankCartPlacementInput = {
  order_id: string;
  company_id: string;
  customer_id: string;
};

/** Fill the native bank checkout's placement actor through Core's immutable attachment contract. */
export async function recordBankCartPlacement(
  container: MedusaContainer,
  input: BankCartPlacementInput,
) {
  await requireCompany(container, input.company_id, input.customer_id);
  const service = container.resolve<CoreService>(B2B_CORE);
  const [context] = await service.listOrderContexts(
    { order_id: input.order_id },
    { take: 1 },
  );
  if (
    !context ||
    context.order_id !== input.order_id ||
    context.company_id !== input.company_id
  )
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Company bank order attribution does not match checkout",
    );
  return await service.attachOrderContext({
    order_id: context.order_id,
    company_id: context.company_id,
    customer_id: context.customer_id,
    origin: context.origin,
    snapshot: context.snapshot,
    snapshot_version: context.snapshot_version,
    placed_by_actor_type: "customer",
    placed_by_actor_id: input.customer_id,
  });
}
