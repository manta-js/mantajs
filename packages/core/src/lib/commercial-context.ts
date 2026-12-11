import { companyAudienceTokens } from "./company-offer-audience";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { MedusaContainer } from "@medusajs/framework/types";
import type B2BCoreService from "../modules/b2b-core/service";

/** Company audiences affect commerce, never identity or resource permissions. */
export async function getCompanyCommercialContext(
  scope: MedusaContainer,
  companyId: string,
) {
  const service = scope.resolve<B2BCoreService>("b2b_core");
  const groupIds = await service.getCompanyGroupIds(companyId);
  return {
    commerce_type: "b2b" as const,
    company_id: companyId,
    company_group_ids: groupIds,
    company_audience: companyAudienceTokens([companyId], groupIds),
  };
}

/** Native hooks merge shallowly; override the nested Customer to isolate personal groups. */
export function withoutPersonalGroups(customer?: Record<string, any> | null) {
  return { ...(customer ?? {}), groups: [] };
}

export async function orderCommercialContext(
  scope: MedusaContainer,
  orderId?: string,
  customer?: Record<string, any> | null,
) {
  return (await resolveOrderCommercialContext(scope, orderId, customer))
    .context;
}

/** Same as orderCommercialContext, plus the order Customer used for extension input. */
export async function resolveOrderCommercialContext(
  scope: MedusaContainer,
  orderId?: string,
  customer?: Record<string, any> | null,
): Promise<{
  context: Record<string, any>;
  customer: Record<string, any> | null;
}> {
  if (!orderId)
    return { context: { commerce_type: "b2c" as const }, customer: null };
  const [binding] = await scope
    .resolve<B2BCoreService>("b2b_core")
    .listOrderContexts({ order_id: orderId });
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: [
      "id",
      "is_draft_order",
      "metadata",
      "sales_channel_id",
      "customer.*",
      "customer.groups.*",
    ],
    filters: { id: orderId },
  });
  const order = data[0] as any;
  const companyId =
    binding?.company_id ??
    (order?.is_draft_order
      ? order.metadata?.b2b_context?.company_id
      : undefined);
  const channel = order?.sales_channel_id
    ? { sales_channel_id: order.sales_channel_id }
    : {};
  const effectiveCustomer = customer ?? order?.customer ?? null;
  if (!companyId)
    return {
      context: { commerce_type: "b2c" as const, ...channel },
      customer: effectiveCustomer,
    };
  return {
    context: {
      ...(await getCompanyCommercialContext(scope, companyId)),
      ...channel,
      customer: withoutPersonalGroups(effectiveCustomer),
    },
    customer: effectiveCustomer,
  };
}

/** Promotion's automatic SQL prefilter treats a missing audience as no match.
 * Empty arrays currently produce an invalid SQL predicate in Medusa2.22.5. */
export function companyPromotionContext(context: Record<string, any>) {
  if (
    !Array.isArray(context.company_group_ids) ||
    context.company_group_ids.length
  )
    return context;
  const { company_group_ids, ...rest } = context;
  return rest;
}
