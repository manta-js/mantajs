import { companyDraftManagement } from "./draft-management";
import { withSalesFilter } from "../sales-scope";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { assertCheckoutContact } from "./checkout-contact";
import { z } from "@medusajs/framework/zod";
import {
  validateAndTransformQuery,
  prepareRetrieveQuery,
} from "@medusajs/framework/http";
import {
  AdminGetDraftOrderParams,
  AdminGetDraftOrdersParams,
} from "@medusajs/medusa/api/admin/draft-orders/validators";
import {
  getOrdersListWorkflow,
  getOrderDetailWorkflow,
  updateDraftOrderWorkflow,
} from "@medusajs/medusa/core-flows";
import {
  defaultAdminOrderFields,
  defaultAdminListOrderFields,
  listTransformQueryConfig,
} from "@medusajs/medusa/api/admin/draft-orders/query-config";
import { defaultAdminRetrieveOrderFields } from "@medusajs/medusa/api/admin/orders/query-config";
import { adminDraftOrderRoutesMiddlewares } from "@medusajs/medusa/api/admin/draft-orders/middlewares";
import { core, companyAddresses } from "./context";
import { withDraftOperationPolicies } from "./draft-operation-policy";
import { body } from "./admin";
import {
  orderAttributionFilter,
  scopedOrderFilters,
} from "./order-segmentation";
import { createCompanyDraftOrderWorkflow } from "../workflows/company-draft";
import {
  nativeOrderPage,
  orderContextCompany,
  withCompanyAttribution,
} from "../steps/company-resources";

/** Native API selection syntax (*relation) must be parsed before passing fields
 * into workflows/Query. Include native Order totals so drafts expose their amounts. */
export const companyDraftDetailQueryConfig = {
  defaults: [
    ...new Set([
      ...defaultAdminOrderFields,
      ...defaultAdminRetrieveOrderFields,
      "customer_id",
      "sales_channel_id",
      "currency_code",
      "raw_total",
      "is_draft_order",
      "*promotions",
    ]),
  ],
  isList: false,
  entity: "order",
};

const id = z.string().min(1).max(100);
export const companyDraftCreateSchema = z
  .object({
    company_id: id,
    region_id: id,
    sales_channel_id: id,
    customer_id: id,
    email: z.string().trim().email().optional(),
    shipping_phone: z.string().trim().min(1).max(100).optional(),
    shipping_address_id: id.optional(),
    items: z
      .array(
        z
          .object({
            variant_id: id.nullish(),
            title: z.string().nullish(),
            quantity: z.number().positive(),
            unit_price: z.number().nonnegative().nullish(),
            metadata: z.record(z.string(), z.unknown()).nullish(),
          })
          .strict()
          .refine(
            (item) => !!(item.variant_id || item.title),
            "Item needs a variant_id or title",
          ),
      )
      .max(100)
      .optional(),
    promo_codes: z.array(z.string()).max(100).optional(),
    shipping_methods: z
      .array(
        z
          .object({
            name: z.string(),
            shipping_option_id: id,
            amount: z.number().nonnegative(),
            data: z.record(z.string(), z.unknown()).optional(),
          })
          .strict(),
      )
      .optional(),
    locale: z.string().optional(),
    no_notification_order: z.boolean().optional(),
  })
  .strict();
export const companyDraftUpdateSchema = z
  .object({
    sales_channel_id: id.optional(),
    shipping_address_id: id.optional(),
    locale: z.string().optional(),
    email: z.string().trim().email().optional(),
    shipping_phone: z.string().trim().min(1).max(100).optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict();

export async function requireCompanyDraft(
  scope: MedusaContainer,
  orderId: string,
  companyId?: string,
) {
  const [binding] = await core(scope).listOrderContexts({
    order_id: orderId,
    ...(companyId ? { company_id: companyId } : {}),
  });
  if (!binding)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Company draft order not found",
    );
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: ["id", "is_draft_order", "status"],
    filters: { id: orderId },
  });
  if (!data[0]?.is_draft_order)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Company draft order not found",
    );
  return binding;
}
export function companyDraftOperation(
  handler: (req: any, res: any) => Promise<any>,
) {
  return async (req: MedusaRequest, res: MedusaResponse) => {
    return withDraftOperationPolicies(req, async () => {
      await requireCompanyDraft(
        req.scope,
        req.params.id,
        typeof req.query.company_id === "string"
          ? req.query.company_id
          : undefined,
      );
      return handler(req, res);
    });
  };
}
export async function validateCompanyDraftConversion(
  scope: MedusaContainer,
  orderId: string,
) {
  const binding = await requireCompanyDraft(scope, orderId);
  const company = await core(scope).retrieveCompany(binding.company_id);
  const {
    data: [draft],
  } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: ["id", "email", "currency_code", "shipping_address.phone"],
    filters: { id: orderId },
  });
  if (
    company.status !== "active" ||
    company.currency_code !== draft.currency_code
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Company is not available for this order",
    );
  assertCheckoutContact(draft);
}

/**
 * Native Draft list input scoped in SQL to Company drafts, or to one Company.
 * Rows are matched to their attribution by order id.
 */
export function companyDraftListInput(req: MedusaRequest) {
  const { company_id: companyId, ...filters } = req.filterableFields ?? {};
  const {
    skip: offset = 0,
    take: limit = 20,
    ...pagination
  } = req.queryConfig.pagination;
  const fields = req.queryConfig.fields ?? defaultAdminListOrderFields;
  return {
    fields: fields.includes("id") ? fields : ["id", ...fields],
    variables: {
      filters: scopedOrderFilters(
        withSalesFilter(req.scope, filters, "order"),
        { is_draft_order: true },
        orderAttributionFilter({
          type: "company",
          company_id: typeof companyId === "string" ? companyId : undefined,
        }),
      ),
      skip: offset,
      take: limit,
      ...pagination,
    },
  };
}
/** Company drafts with their attribution and Company, as the Company order lists. */
export async function listCompanyDrafts(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const input = companyDraftListInput(req);
  const { result } = await getOrdersListWorkflow(req.scope).run({ input });
  const { rows, count } = nativeOrderPage(result);
  return res.json({
    draft_orders: await withCompanyAttribution(req.scope, rows),
    count,
    offset: input.variables.skip,
    limit: input.variables.take,
  });
}
export async function createCompanyDraft(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const input = body(companyDraftCreateSchema, req);
  const { result } = await createCompanyDraftOrderWorkflow(req.scope).run({
    input: {
      ...input,
      actor_id: (req as any).auth_context?.actor_id,
      origin: "admin",
    },
  });
  return res
    .status(201)
    .json({ draft_order: await readCompanyDraft(req.scope, result.id) });
}
/** Match the native selectable channels; an arbitrary or disabled ID is not a valid update. */
export async function validateCompanyDraftSalesChannel(scope: MedusaContainer, salesChannelId: string) {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "sales_channel", fields: ["id", "is_disabled"], filters: { id: salesChannelId },
  });
  if (data.length !== 1 || data[0].id !== salesChannelId || data[0].is_disabled)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose an active sales channel");
}
/** A proposal owns its draft channel from preparation onward. This is checked
 * inside the existing draft/proposition mutation lease on both public paths. */
export async function assertCompanyDraftSalesChannelMutable(scope: MedusaContainer, draftId: string) {
  if (!scope.hasRegistration("b2b_proposition_management")) return;
  const engine = scope.resolve<{ listPropositions?: (filter: Record<string, unknown>, config: Record<string, unknown>) => Promise<{ id: string }[]> }>("b2b_proposition_management");
  if (typeof engine?.listPropositions !== "function")
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Cannot verify draft negotiation ownership");
  const linked = await engine.listPropositions({ draft_order_id: draftId }, { take: 1, select: ["id"] });
  if (!Array.isArray(linked))
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Cannot verify draft negotiation ownership");
  if (linked.length)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Changing a proposal sales channel is not supported; create another proposition",
      "negotiation_sales_channel_immutable",
    );
}
/** Only Company-owned addresses can replace draft addresses. Attribution/contact provenance stays immutable. */
export async function updateCompanyDraft(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const binding = await requireCompanyDraft(req.scope, req.params.id);
  const input = body(companyDraftUpdateSchema, req);
  if (input.sales_channel_id !== undefined) {
    await assertCompanyDraftSalesChannelMutable(req.scope, req.params.id);
    await validateCompanyDraftSalesChannel(req.scope, input.sales_channel_id);
  }
  const addresses = input.shipping_address_id
    ? await companyAddresses(
        req.scope,
        binding.company_id,
        input.shipping_address_id,
      )
    : {};
  if (input.shipping_phone !== undefined) {
    if (!(addresses as any).shipping_address) {
      const current = await readCompanyDraft(req.scope, req.params.id);
      (addresses as any).shipping_address = { ...current.shipping_address };
      delete (addresses as any).shipping_address.id;
    }
    (addresses as any).shipping_address.phone = input.shipping_phone;
  }
  await updateDraftOrderWorkflow(req.scope).run({
    input: {
      id: req.params.id,
      user_id: (req as any).auth_context?.actor_id,
      ...addresses,
      ...(input.sales_channel_id !== undefined ? { sales_channel_id: input.sales_channel_id } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.locale !== undefined ? { locale: input.locale } : {}),
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
    },
  });
  return res.json({
    draft_order: await readCompanyDraft(req.scope, req.params.id),
  });
}
export const companyDraftOrderMiddlewares = [
  {
    matcher: "/admin/b2b/draft-orders",
    method: ["GET" as const],
    middlewares: [
      validateAndTransformQuery(
        AdminGetDraftOrdersParams.extend({ company_id: id.optional() }),
        listTransformQueryConfig,
      ),
    ],
  },
  {
    matcher: "/admin/b2b/draft-orders/:id",
    method: ["GET" as const],
    middlewares: [
      validateAndTransformQuery(
        AdminGetDraftOrderParams,
        companyDraftDetailQueryConfig,
      ),
    ],
  },
  ...adminDraftOrderRoutesMiddlewares
    .filter(
      (route) =>
        typeof route.matcher === "string" && route.matcher.includes("/:id/"),
    )
    .map((route) => ({
      ...route,
      matcher: String(route.matcher).replace(
        "/admin/draft-orders",
        "/admin/b2b/draft-orders",
      ),
    })),
];

export async function readCompanyDraft(
  scope: MedusaContainer,
  id: string,
  fields?: string[],
) {
  const binding = await requireCompanyDraft(scope, id);
  const selectedFields =
    fields ??
    (await prepareRetrieveQuery({}, companyDraftDetailQueryConfig))
      .remoteQueryConfig.fields;
  const { result } = await getOrderDetailWorkflow(scope).run({
    input: {
      order_id: id,
      fields: selectedFields,
      filters: { is_draft_order: true },
    },
  });
  return {
    ...result,
    b2b_context: binding,
    draft_management: await companyDraftManagement(scope, id, binding.company_id),
    company: await orderContextCompany(scope, binding),
  };
}
export async function getCompanyDraft(req: MedusaRequest, res: MedusaResponse) {
  return res.json({
    draft_order: await readCompanyDraft(
      req.scope,
      req.params.id,
      req.queryConfig?.fields,
    ),
  });
}
