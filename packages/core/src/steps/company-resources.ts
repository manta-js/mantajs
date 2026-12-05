import { enrichSalesContext, withSalesFilter } from "../sales-scope";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { getOrdersListWorkflow } from "@medusajs/medusa/core-flows";
import {
  defaultAdminOrderFields,
  defaultAdminRetrieveOrderFields,
} from "@medusajs/medusa/api/admin/orders/query-config";
import { core, requireCompany, pagination, cartFields } from "../lib/context";
import {
  orderAttributionFilter,
  scopedOrderFilters,
} from "../lib/order-segmentation";
import { companyCartFilter } from "../lib/company-carts";
export {
  requireCompany,
  requireCart,
  resolveCompanyContext,
  pricingContext,
} from "../lib/context";
export { getCompanyCommercialContext } from "../lib/commercial-context";

export function orderSelection(query: Record<string, any> = {}) {
  const { limit, offset } = pagination(query);
  const filters: Record<string, any> = {};
  for (const key of ["q", "status", "email", "customer_id", "display_id"])
    if (query[key] !== undefined && query[key] !== "")
      filters[key] = query[key];
  const requested = String(query.order || "-created_at");
  const field = requested.replace(/^-/, "");
  if (!["created_at", "updated_at", "display_id", "id"].includes(field))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Unsupported order sort field",
    );
  return {
    filters,
    limit,
    offset,
    order: {
      [field]: requested.startsWith("-") ? "DESC" : "ASC",
      ...(field !== "id" ? { id: "ASC" } : {}),
    },
  };
}
/** Privileged selection primitive; Store workflows must validate their current actor first. */
export async function selectCompanyOrders(
  scope: MedusaContainer,
  companyId?: string,
  query: Record<string, any> = {},
  fields = defaultAdminOrderFields,
  nativeFilters: Record<string, any> = {},
) {
  const { filters, limit, offset, order } = orderSelection(query);
  const { orders, count } = await listCompanyOrders(
    scope,
    companyOrderListInput(
      companyId,
      fields,
      [withSalesFilter(scope, filters, "order"), nativeFilters],
      {
        skip: offset,
        take: limit,
        order,
      },
    ),
  );
  return { orders, count, limit, offset };
}
type CompanyOrderListInput = ReturnType<typeof companyOrderListInput>;
/**
 * Native order list input scoped to one Company, or to every Company order.
 * The attribution joins the filters in SQL, so neither the count nor a page
 * ever includes another Company or a personal order. Build it at the call.
 */
export function companyOrderListInput(
  companyId: string | undefined,
  fields: string[],
  filters: Record<string, any>[],
  pagination: { skip: number; take: number; order?: Record<string, any> },
) {
  return {
    // Rows are matched to their attribution by order id.
    fields: fields.includes("id") ? fields : ["id", ...fields],
    variables: {
      filters: scopedOrderFilters(
        ...filters,
        orderAttributionFilter({ type: "company", company_id: companyId }),
        { is_draft_order: false },
      ),
      ...pagination,
    },
  };
}
/** Rows and count of a native order list result, whichever shape it has. */
export function nativeOrderPage(result: unknown): {
  rows: any[];
  count: number;
} {
  const data = result as any;
  return Array.isArray(data)
    ? { rows: data, count: data.length }
    : { rows: data.rows, count: data.metadata.count };
}
/**
 * Adds `b2b_context` and `company` to the rows of one page, in their order and
 * with every native field. Reads the page's attributions, and live Companies
 * only for snapshots without a name: a recorded name is never replaced.
 */
export async function withCompanyAttribution(
  scope: MedusaContainer,
  rows: any[],
) {
  if (!rows.length) return [];
  const contexts = await core(scope).listOrderContexts(
    { order_id: rows.map((row) => row.id) },
    { take: rows.length },
  );
  const byOrder = new Map(
    contexts.map((context) => [context.order_id, context]),
  );
  const companyIds = [
    ...new Set(
      contexts
        .filter((context) => !(context.snapshot as any)?.company?.name)
        .map((context) => context.company_id),
    ),
  ];
  const companies = companyIds.length
    ? await core(scope).listCompanies(
        { id: companyIds },
        { take: companyIds.length },
      )
    : [];
  const byCompany = new Map(companies.map((company) => [company.id, company]));
  return enrichSalesContext(
    scope,
    rows.map((row) => {
      const context = byOrder.get(row.id);
      return {
        ...row,
        b2b_context: context,
        company: context
          ? attributedCompany(context, byCompany.get(context.company_id))
          : null,
      };
    }),
    "order",
  );
}
/** Company orders with their attribution and Company, whatever fields were asked. */
export async function listCompanyOrders(
  scope: MedusaContainer,
  input: CompanyOrderListInput,
) {
  const { result } = await getOrdersListWorkflow(scope).run({ input });
  const { rows, count } = nativeOrderPage(result);
  return { orders: await withCompanyAttribution(scope, rows), count };
}
export async function requireCompanyOrder(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  customerId?: string,
) {
  if (customerId) await requireCompany(scope, companyId, customerId);
  const [binding] = await core(scope).listOrderContexts({
    order_id: orderId,
    company_id: companyId,
  });
  if (!binding)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Order not found in this company",
    );
  return binding;
}
export async function readCompanyOrder(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  customerId?: string,
  fields = defaultAdminRetrieveOrderFields,
) {
  const binding = await requireCompanyOrder(
    scope,
    companyId,
    orderId,
    customerId,
  );
  const { result } = await getOrdersListWorkflow(scope).run({
    input: {
      fields,
      variables: {
        filters: { id: orderId, is_draft_order: false },
        skip: 0,
        take: 1,
      },
    },
  });
  const data = result as any;
  const order = (Array.isArray(data) ? data : data.rows)[0];
  if (!order)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found");
  return {
    ...order,
    b2b_context: binding,
    company: await orderContextCompany(scope, binding),
  };
}
type OrderBinding = { company_id: string; snapshot?: unknown };
/**
 * Company as recorded at placement, completed from the live record when the
 * snapshot is partial. The id always comes from the attribution.
 */
export function attributedCompany(binding: OrderBinding, live?: object) {
  return {
    ...live,
    ...(binding.snapshot as any)?.company,
    id: binding.company_id,
  };
}
export async function orderContextCompany(
  scope: MedusaContainer,
  binding: OrderBinding,
) {
  const named = (binding.snapshot as any)?.company?.name;
  return attributedCompany(
    binding,
    named ? undefined : await core(scope).retrieveCompany(binding.company_id),
  );
}
export async function selectCompanyCarts(
  scope: MedusaContainer,
  companyId: string,
  query: Record<string, any> = {},
  nativeFilters: Record<string, any> = {},
) {
  const { limit, offset } = pagination(query);
  const completed = String(query.completed ?? "false");
  if (!["true", "false", "all"].includes(completed))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "completed must be true, false or all",
    );
  const { data, metadata } = await scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      fields: cartFields,
      filters: {
        $and: [
          withSalesFilter(scope, nativeFilters, "cart"),
          companyCartFilter(companyId),
        ],
        ...(completed === "false"
          ? { completed_at: null }
          : completed === "true"
            ? { completed_at: { $ne: null } }
            : {}),
      },
      pagination: {
        skip: offset,
        take: limit,
        order: { created_at: "DESC", id: "ASC" },
      },
    });
  return { carts: data, count: metadata?.count ?? data.length, limit, offset };
}
