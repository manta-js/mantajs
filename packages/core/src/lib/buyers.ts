import { validateAndTransformQuery } from "@medusajs/framework";
import { z } from "@medusajs/framework/zod";
import { AdminCustomersParams } from "@medusajs/medusa/api/admin/customers/validators";
import { listTransformQueryConfig } from "@medusajs/medusa/api/admin/customers/query-config";
import { buyerLifecycleStatuses } from "./buyer-lifecycle";
import { withSalesFilter } from "../sales-scope";
import type { MedusaContainer } from "@medusajs/framework/types";
import { adminCustomerRoutesMiddlewares } from "@medusajs/medusa/api/admin/customers/middlewares";
import { core } from "./context";

export type BuyerCompanyLink = {
  buyer_id: string;
  company_id: string;
  name: string;
  available: boolean;
  status: string;
  active: boolean;
};

/** Every Company link of each customer, active or not, keyed by customer ID. */
export async function buyerCompanyLinks(
  scope: MedusaContainer,
  customerIds: string[],
) {
  const links = new Map<string, BuyerCompanyLink[]>(
    customerIds.map((id) => [id, []]),
  );
  if (!customerIds.length) return links;
  const buyers = await core(scope).listBuyers(
    withSalesFilter(scope, { customer_id: customerIds }, "owned"),
    { take: null },
  );
  const companies = buyers.length
    ? await core(scope).listCompanies(
        { id: [...new Set(buyers.map((buyer) => buyer.company_id))] },
        { take: null },
      )
    : [];
  const byId = new Map(companies.map((company) => [company.id, company]));
  for (const buyer of buyers) {
    const company = byId.get(buyer.company_id);
    links.get(buyer.customer_id)?.push({
      buyer_id: buyer.id,
      company_id: buyer.company_id,
      name: company?.name ?? "Company unavailable",
      available: !!company,
      status: company?.status ?? "active",
      active: buyer.active,
    });
  }
  for (const list of links.values())
    list.sort((a, b) => a.name.localeCompare(b.name));
  return links;
}

export async function withBuyerCompanies<T extends { id: string }>(
  scope: MedusaContainer,
  customers: T[],
) {
  const links = await buyerCompanyLinks(
    scope,
    customers.map((customer) => customer.id),
  );
  return customers.map((customer) => ({
    ...customer,
    b2b_companies: links.get(customer.id) ?? [],
  }));
}

/**
 * Native customer validation and query configs on the Buyer prefix.
 * Deletion and customer-group membership stay native and B2C-only.
 */
export const buyerRouteMiddlewares = adminCustomerRoutesMiddlewares
  .filter((route) => {
    const matcher = String(route.matcher);
    const methods = [route.method ?? []].flat();
    if (matcher === "/admin/customers/{*splat}") return true;
    if (matcher === "/admin/customers") return methods.includes("GET");
    if (!matcher.startsWith("/admin/customers/:id")) return false;
    if (matcher.includes("/customer-groups")) return false;
    return !(matcher === "/admin/customers/:id" && methods.includes("DELETE"));
  })
  .map((route) => ({
    ...route,
    ...(route.matcher === "/admin/customers" ? { middlewares: [
      ...(route.middlewares ?? []).slice(0, -1),
      validateAndTransformQuery(AdminCustomersParams.extend({ lifecycle: z.enum(buyerLifecycleStatuses).optional() }), listTransformQueryConfig),
    ] } : {}),
    matcher: String(route.matcher).replace(
      "/admin/customers",
      "/admin/b2b/buyers",
    ),
  }));

/** Native customer list validation on the Buyer picker of a Company. */
export const buyerCandidateMiddlewares = adminCustomerRoutesMiddlewares
  .filter(
    (route) =>
      route.matcher === "/admin/customers" &&
      [route.method ?? []].flat().includes("GET"),
  )
  .map((route) => ({
    ...route,
    matcher: "/admin/b2b/companies/:company_id/buyer-candidates",
  }));
