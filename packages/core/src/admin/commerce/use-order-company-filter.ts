import { useCompanyOrderScope } from "./company-order-scope";
import type {} from "../../types/rbac";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { listOrderCompanies, type CompanyOptionPage } from "./order-identity";

type Client = { fetch: <T>(path: string) => Promise<T> };
export function useOrderCompanyFilter(client: Client) {
  const { hasPermission } = usePermissions();
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const selectedCompany = params.get("company_id");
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
  if (fixedCompanyId || ((!enabled || result.error) && !selectedCompany)) return undefined;
  // An incoming filter remains visible/removable without directory access or
  // while its name is loading. Do not silently filter Orders behind a hidden chip.
  const visibleOptions = enabled && !result.error ? result.options : [];
  const options = selectedCompany && !visibleOptions.some(option => option.value === selectedCompany)
    ? [...visibleOptions, {value: selectedCompany, label: t("b2b.orders.selectedCompany")}]
    : visibleOptions;
  return { key: "company_id", label: t("b2b.orders.company"), type: "select" as const, searchable: true, multiple: false, options };
}
