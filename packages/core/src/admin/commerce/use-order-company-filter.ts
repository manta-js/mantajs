import { useQuery } from "@tanstack/react-query";
import { listOrderCompanies, type CompanyOptionPage } from "./order-identity";

type Client = { fetch: <T>(path: string) => Promise<T> };
export function useOrderCompanyFilter(client: Client) {
  const companies = useQuery({
    queryKey: ["b2b-order-company-filter"],
    queryFn: () => listOrderCompanies(offset => client.fetch<CompanyOptionPage>(`/admin/b2b/companies?limit=100&offset=${offset}&order=name`)),
  });
  if (companies.error) throw companies.error;
  return { key: "company_id", label: "Company", type: "select" as const, searchable: true, multiple: false, options: companies.data ?? [] };
}
