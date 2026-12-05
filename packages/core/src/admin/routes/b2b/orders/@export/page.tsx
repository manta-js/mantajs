import { useState } from "react";
import { Button, FocusModal, Heading, Text } from "@medusajs/ui";
import { useNavigate, useSearchParams } from "react-router-dom";
import { commerceScreen } from "../../../../commerce/screen";
import { useSalesPortfolio } from "../../../../lib/sales-portfolio";

const native = commerceScreen("orderExport");
const OrderExport = () => {
  const portfolio = useSalesPortfolio();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const close = () => {
    if (!busy) navigate({ pathname: "/b2b/orders", search: params.toString() });
  };
  if (!portfolio.loading && !portfolio.error && !portfolio.context)
    return <native.Page />;
  async function download() {
    setBusy(true);
    setError("");
    try {
      let remembered = "";
      try {
        remembered =
          sessionStorage.getItem(
            `manta:order-export:${portfolio.context?.user_id}`,
          ) || "";
      } catch {
        /* Browser storage is optional. */
      }
      const query = new URLSearchParams(remembered);
      params.forEach((value, key) => query.set(key, value));
      query.delete("portfolio");
      query.delete("sales_representative_id");
      query.delete("unassigned");
      Object.entries(portfolio.query).forEach(([key, value]) =>
        query.set(key, value),
      );
      query.delete("limit");
      query.delete("offset");
      query.set("format", "csv");
      const path = `/admin/b2b/orders/export?${query}`;
      const sdk = (window as any).__sdk;
      const response: Response = sdk?.client?.fetch
        ? await sdk.client.fetch(path, { headers: { accept: "text/csv" } })
        : await fetch(path, {
            credentials: "include",
            headers: { accept: "text/csv" },
          });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || `Export failed (${response.status}).`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "b2b-orders.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FocusModal
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <FocusModal.Content>
        <FocusModal.Header>
          <FocusModal.Title>Export B2B orders</FocusModal.Title>
          <FocusModal.Description className="sr-only">
            Download an authenticated CSV export using the current portfolio and
            order filters.
          </FocusModal.Description>
        </FocusModal.Header>
        <FocusModal.Body className="flex flex-col items-center overflow-y-auto px-6 py-16">
          <div className="flex w-full max-w-xl flex-col gap-4">
            <Heading>Export current selection</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              The export uses the current company, portfolio and order filters.
              Access is checked again while preparing the file. The file is
              downloaded directly and is never published at a public URL.
            </Text>
            <Text size="small">
              {portfolio.context?.restricted || portfolio.selected === "mine"
                ? "Scope: My portfolio"
                : portfolio.selected === "all"
                  ? "Scope: All accessible companies"
                  : "Scope: Selected portfolio"}
            </Text>
            {portfolio.loading && (
              <div
                aria-busy="true"
                className="bg-ui-bg-subtle h-12 animate-pulse rounded-md"
              />
            )}
            {(error || portfolio.error) && (
              <Text role="alert" size="small" className="text-ui-fg-error">
                {error || portfolio.error}
              </Text>
            )}
          </div>
        </FocusModal.Body>
        <FocusModal.Footer>
          <Button
            size="small"
            variant="secondary"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            size="small"
            disabled={portfolio.loading || Boolean(portfolio.error) || busy}
            isLoading={busy}
            onClick={download}
          >
            Download CSV
          </Button>
        </FocusModal.Footer>
      </FocusModal.Content>
    </FocusModal>
  );
};
export default OrderExport;
