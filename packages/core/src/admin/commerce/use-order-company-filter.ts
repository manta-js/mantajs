import { useCompanyOrderScope } from "./company-order-scope";
import type {} from "../../types/rbac";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { useQuery } from "@tanstack/react-query";
import { listOrderCompanies, type CompanyOptionPage } from "./order-identity";

type Client = { fetch: <T>(path: string) => Promise<T> };
export function useOrderCompanyFilter(client: Client) {
  const { hasPermission } = usePermissions();
  const fixedCompanyId = useCompanyOrderScope();
  const canReadCompanies = hasPermission("b2b_company:read");
  const companies = useQuery({
    enabled: canReadCompanies && !fixedCompanyId,
    queryKey: ["b2b-order-company-filter"],
    queryFn: () => listOrderCompanies(offset => client.fetch<CompanyOptionPage>(`/admin/b2b/companies?limit=100&offset=${offset}&order=name`)),
  });
  // An optional directory permission/failure never removes the authorized Orders list.
  if (fixedCompanyId || !canReadCompanies || companies.error) return undefined;
  return { key: "company_id", label: "Company", type: "select" as const, searchable: true, multiple: false, options: companies.data ?? [] };
}
