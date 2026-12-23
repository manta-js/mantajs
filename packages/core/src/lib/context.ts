import { assertCompanyCapability, type CompanyCapability } from "./company-roles";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import type { MedusaContainer } from "@medusajs/framework/types";
import { defaultStoreCartFields } from "@medusajs/medusa/api/store/carts/query-config";
import B2BCoreService from "../modules/b2b-core/service";
import { hasBuyerAccess, assertCompanyResource } from "./policy";
import {
  getCompanyCommercialContext,
  withoutPersonalGroups,
} from "./commercial-context";
export const core = (scope: MedusaContainer) =>
  scope.resolve<B2BCoreService>("b2b_core");
export function fail(message = "Resource not available"): never {
  throw new MedusaError(MedusaError.Types.FORBIDDEN, message);
}

export type CompanyActor =
  | { type: "customer"; id: string }
  | { type: "user" | "system"; id?: string };
/** Backend callers must authenticate privileged actors before calling this operation. */
export async function resolveCompanyContext(
  scope: MedusaContainer,
  companyId: string,
  actor: CompanyActor,
  operation: "buy" | "manage" = "buy",
) {
  const company =
    actor.type === "customer"
      ? await requireCompany(scope, companyId, actor.id)
      : await core(scope).retrieveCompany(companyId);
  if (operation === "buy" && company.status !== "active")
    fail("Company access is not available");
  return {
    company,
    actor,
    ...(await getCompanyCommercialContext(scope, companyId)),
  };
}
export async function requireCompany(
  scope: MedusaContainer,
  companyId: string,
  customerId?: string,
  capability?: CompanyCapability,
) {
  if (!customerId)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Sign in to buy for a company",
    );
  const customer = await scope
    .resolve(Modules.CUSTOMER)
    .retrieveCustomer(customerId)
    .catch(() => null);
  if (!customer) fail();
  const svc = core(scope);
  const company = await svc.retrieveCompany(companyId).catch(() => null);
  if (!company) fail();
  const buyers = await svc.listBuyers({
    company_id: companyId,
    customer_id: customerId,
    active: true,
  });
  if (!hasBuyerAccess(company, buyers, customerId))
    fail("Company access is not available");
  if (capability) {
    const member = buyers.find(b => b.active && b.company_id === company.id && b.customer_id === customerId);
    if (!member) fail("Company access is not available");
    assertCompanyCapability(member.role, capability);
  }
  return company;
}
export const cartFields = [
  ...new Set([
    ...defaultStoreCartFields.filter(
      (field) => !field.includes(".") && !field.startsWith("*"),
    ),
    "id",
    "customer_id",
    "email",
    "customer.id",
    "customer.email",
    "customer.first_name",
    "customer.last_name",
    "currency_code",
    "region_id",
    "sales_channel_id",
    "metadata",
    "completed_at",
    "created_at",
    "updated_at",
    "subtotal",
    "original_total",
    "total",
    "raw_total",
    "raw_credit_line_total",
    "tax_total",
    "discount_total",
    "credit_line_total",
    "credit_lines.*",
    "credit_lines.metadata",
    "shipping_total",
    "promotions.*",
    "items.*",
    "shipping_address.*",
    "billing_address.*",
    "shipping_methods.*",
    "payment_collection.*",
    "payment_collection.payment_sessions.*",
  ]),
];
export async function getCart(scope: MedusaContainer, id: string) {
  const { data } = await scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph(
      { entity: "cart", fields: cartFields, filters: { id } },
      { throwIfKeyNotFound: true },
    );
  return data[0] as any;
}
export async function requireCart(
  scope: MedusaContainer,
  companyId: string,
  cartId: string,
  customerId?: string,
) {
  const company = await requireCompany(scope, companyId, customerId, "carts.prepare");
  const [binding] = await core(scope).listCartContexts({
    cart_id: cartId,
    company_id: companyId,
  });
  assertCompanyResource(companyId, binding);
  const cart = await getCart(scope, cartId);
  if (
    cart.id !== cartId ||
    cart.metadata?.b2b_context?.company_id &&
    cart.metadata.b2b_context.company_id !== companyId
  )
    fail("Business cart attribution is inconsistent");
  if (cart.currency_code !== company.currency_code)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Company currency and cart differ",
    );
  return cart;
}

/** Commercial hooks are trusted orchestration, not an authorization boundary.
 * The current HTTP actor is checked by the company routes; the creator remains history.
 */
export async function pricingContext(
  scope: MedusaContainer,
  cartId?: string,
  initial?: {
    company_id: string;
    customer_id?: string;
    origin?: string;
    sales_channel_id?: string;
  },
  trustedCustomer?: Record<string, any> | null,
) {
  if (initial) {
    const company =
      initial.origin && initial.origin !== "store"
        ? await core(scope).retrieveCompany(initial.company_id)
        : await requireCompany(scope, initial.company_id, initial.customer_id);
    if (company.status !== "active") fail("Company access is not available");
    return {
      ...(await getCompanyCommercialContext(scope, initial.company_id)),
      ...(initial.sales_channel_id
        ? { sales_channel_id: initial.sales_channel_id }
        : {}),
      customer: withoutPersonalGroups(trustedCustomer),
    };
  }
  if (!cartId) return { commerce_type: "b2c" };
  const cart = await getCart(scope, cartId);
  const [ctx] = await core(scope).listCartContexts({ cart_id: cartId });
  if (!ctx && !cart.metadata?.b2b_context)
    return { commerce_type: "b2c", sales_channel_id: cart.sales_channel_id };
  if (
    !ctx ||
    (cart.metadata?.b2b_context?.company_id &&
      ctx.company_id !== cart.metadata.b2b_context.company_id)
  )
    fail("Business cart attribution is incomplete");
  const company = await core(scope).retrieveCompany(ctx.company_id);
  if (company.status !== "active") fail("Company access is not available");
  if (company.currency_code !== cart.currency_code)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Company currency and cart differ",
    );
  return {
    ...(await getCompanyCommercialContext(scope, ctx.company_id)),
    sales_channel_id: cart.sales_channel_id,
    customer: withoutPersonalGroups(trustedCustomer ?? cart.customer),
  };
}
export function pagination(query: Record<string, any> = {}) {
  const limit = Number(query.limit ?? 20),
    offset = Number(query.offset ?? 0);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isInteger(offset) ||
    offset < 0
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Use a limit between 1 and 100 and a non-negative offset",
    );
  return { limit, offset };
}
export function nativeAddress(address: Record<string, any>) {
  return Object.fromEntries(
    [
      "first_name",
      "last_name",
      "company",
      "address_1",
      "address_2",
      "city",
      "province",
      "postal_code",
      "country_code",
      "phone",
    ].map((key) => [key, address[key] ?? undefined]),
  );
}
export async function companyAddresses(
  scope: MedusaContainer,
  companyId: string,
  shippingId?: string,
) {
  const svc = core(scope);
  const [billing] = await svc.listCompanyAddresses(
    { company_id: companyId, kind: "billing" },
    { take: 1 },
  );
  let shipping;
  if (shippingId) {
    [shipping] = await svc.listCompanyAddresses(
      { company_id: companyId, id: shippingId },
      { take: 1 },
    );
  } else {
    [shipping] = await svc.listCompanyAddresses(
      { company_id: companyId, is_default_shipping: true },
      { take: 1 },
    );
    if (!shipping)
      [shipping] = await svc.listCompanyAddresses(
        { company_id: companyId, kind: "shipping" },
        { take: 1, order: { created_at: "ASC", id: "ASC" } },
      );
    shipping ??= billing;
  }
  if (!billing || !shipping)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Company billing and shipping addresses are required",
    );
  return {
    billing_address: nativeAddress(billing),
    shipping_address: nativeAddress(shipping),
  };
}
