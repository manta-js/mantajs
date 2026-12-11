import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { salesCompanySql } from "../sales-scope";
import { withSalesFilter } from "../sales-scope";
import type { MedusaContainer } from "@medusajs/framework/types";
import { adminCustomerRoutesMiddlewares } from "@medusajs/medusa/api/admin/customers/middlewares";
import { core } from "./context";

export type BuyerCompanyLink = {
  buyer_id: string | null;
  invitation_id?: string;
  invitation_status?: string | null;
  delivery_status?: string | null;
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
  const portfolio = salesCompanySql(scope, "invitation.company_id");
  const { rows: invitations } = await scope.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(`
    select distinct on (customer.id, invitation.company_id) customer.id as customer_id,
      invitation.id, invitation.company_id, invitation.status, invitation.expires_at, invitation.delivery_status
    from customer join b2b_company_invitation invitation on (
      (lower(trim(invitation.email)) = lower(trim(customer.email)) and (invitation.status <> 'accepted' or invitation.accepted_customer_id = customer.id))
      or (invitation.status = 'accepted' and invitation.accepted_customer_id = customer.id))
    join b2b_company company on company.id = invitation.company_id and company.deleted_at is null
    where customer.id = any(?::text[]) and customer.deleted_at is null and invitation.deleted_at is null
      ${portfolio ? `and (${portfolio.sql})` : ""}
    order by customer.id, invitation.company_id, coalesce(invitation.token_issued_at, invitation.created_at) desc, invitation.id desc
  `, [customerIds, ...(portfolio?.bindings ?? [])] as any[]);
  const companyIds = [...new Set([...buyers.map(buyer => buyer.company_id), ...invitations.map((invite: any) => invite.company_id)])];
  const companies = companyIds.length ? await core(scope).listCompanies({ id: companyIds }, { take: null }) : [];
  const byId = new Map(companies.map(company => [company.id, company]));
  for (const buyer of buyers) {
    const company = byId.get(buyer.company_id);
    links.get(buyer.customer_id)?.push({ buyer_id: buyer.id, company_id: buyer.company_id,
      name: company?.name ?? "Company unavailable", available: !!company,
      status: company?.status ?? "active", active: buyer.active });
  }
  for (const invitation of invitations) {
    const list = links.get(invitation.customer_id);
    if (!list) continue;
    let link = list.find(link => link.company_id === invitation.company_id);
    if (!link) {
      const company = byId.get(invitation.company_id);
      link = { buyer_id: null, company_id: invitation.company_id, name: company?.name ?? "Company unavailable", available: !!company, status: company?.status ?? "active", active: false };
      list.push(link);
    }
    link.invitation_id = invitation.id;
    link.invitation_status = invitation.status === "pending" && new Date(invitation.expires_at).getTime() <= Date.now() ? "expired" : invitation.status;
    link.delivery_status = invitation.delivery_status;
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
