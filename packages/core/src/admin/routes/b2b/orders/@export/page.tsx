import { useState } from "react";
import { Button, Drawer, Text } from "@medusajs/ui";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { commerceScreen } from "../../../../commerce/screen";
import { useOrderSalesContext } from "../../../../commerce/use-order-sales-filter";
import { orderExportQuery } from "../../../../lib/order-export-query";

const native = commerceScreen("orderExport");
// Use the very SDK instance used by native Orders, including bearer storage and
// backend URL. No debug-console global or same-origin cookie fallback is needed.
const salesClient = { fetch: async <T,>(path: string, options?: { headers?: Record<string, string> }) => {
  const { sdk } = await import("../../../../commerce/screens.js");
  return sdk.client.fetch<T>(path, options);
} };
const OrderExport = () => {
  const portfolio = useOrderSalesContext(salesClient);
  const [params] = useSearchParams();
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const close = () => {
    if (busy) return;
    const fromCompany = location.pathname.startsWith("/b2b/companies/") && id;
    navigate({
      pathname: fromCompany ? `/b2b/companies/${encodeURIComponent(id)}` : "/b2b/orders",
      search: fromCompany ? String(location.state?.restore_params ?? "") : params.toString(),
    });
  };
  const companyExport = location.pathname.startsWith("/b2b/companies/");
  const tracking: Record<string, string> = !companyExport && params.has("portfolio") ? { portfolio: params.get("portfolio")! } : {};
  const unavailableSelection = !portfolio.loading && !portfolio.error && !portfolio.context && tracking.portfolio !== undefined && tracking.portfolio !== "all";
  if (!portfolio.loading && !portfolio.error && !portfolio.context && !unavailableSelection) return <native.Page />;
  async function download() {
    setBusy(true); setError("");
    try {
      const path = `/admin/b2b/orders/export?${orderExportQuery(params, tracking)}`;
      const response = await salesClient.fetch<Response>(path, { headers: { accept: "text/csv" } });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || `${t("b2b.orders.exportFailed")} (${response.status})`);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url; link.download = "company-orders.csv"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  return <Drawer open onOpenChange={open => { if (!open) close(); }}>
    <Drawer.Content>
      <Drawer.Header><Drawer.Title>{t("orders.export.header")}</Drawer.Title><Drawer.Description className="sr-only">{t("orders.export.description")}</Drawer.Description></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-y-4 px-6 py-4">
        <Text size="small" className="text-ui-fg-subtle">{t("b2b.orders.exportCurrentFilters")}</Text>
        {portfolio.loading && <div aria-busy="true" className="bg-ui-bg-subtle h-12 animate-pulse rounded-md" />}
        {(error || portfolio.error || unavailableSelection) && <Text role="alert" size="small" className="text-ui-fg-error">{error || portfolio.error || t("b2b.core.the_portfolio_could_not_be_loaded", { defaultValue: "The portfolio could not be loaded." })}</Text>}
      </Drawer.Body>
      <Drawer.Footer><Button size="small" variant="secondary" disabled={busy} onClick={close}>{t("actions.cancel")}</Button><Button size="small" disabled={portfolio.loading || Boolean(portfolio.error) || unavailableSelection || busy} isLoading={busy} onClick={download}>{t("actions.export")}</Button></Drawer.Footer>
    </Drawer.Content>
  </Drawer>;
};
const Page = () => <PermissionGuard permission="order:read"><OrderExport /></PermissionGuard>;
export default Page;
export const handle = native.handle;
