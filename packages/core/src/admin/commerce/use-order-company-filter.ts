import { useCompanyOrderScope } from "./company-order-scope";
import type {} from "../../types/rbac";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { listOrderCompanies, type CompanyOptionPage } from "./order-identity";

type Client = { fetch: <T>(path: string) => Promise<T> };
export function useOrderCompanyFilter(client: Client) {
  const { hasPermission } = usePermissions();
  const { t } = useTranslation();
  const fixedCompanyId = useCompanyOrderScope();
  const canReadCompanies = hasPermission("b2b_company:read");
  const enabled = canReadCompanies && !fixedCompanyId;
  const [result, setResult] = useState<{ options: { value: string; label: string }[]; error: boolean }>({ options: [], error: false });
  // This optional directory is local to the mounted merchant screen. It must
  // not reuse the embedded QueryClient's unscoped cache after another login.
  useEffect(() => {
    let live = true;
    setResult({ options: [], error: false });
    if (enabled) void listOrderCompanies(offset => client.fetch<CompanyOptionPage>(`/admin/b2b/companies?limit=100&offset=${offset}&order=name`))
      .then(options => { if (live) setResult({ options, error: false }); })
      .catch(() => { if (live) setResult({ options: [], error: true }); });
    return () => { live = false; };
  }, [client, enabled]);
  // An optional directory permission/failure never removes the authorized Orders list.
  if (!enabled || result.error) return undefined;
  return { key: "company_id", label: t("b2b.orders.company"), type: "select" as const, searchable: true, multiple: false, options: result.options };
}
