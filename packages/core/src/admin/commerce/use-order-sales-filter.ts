import { usePortfolioAvailability } from "../lib/use-portfolio-availability";
import { useEffect, useState } from "react";
import { coreLabel, useCoreLocale } from "../i18n/core-labels";
import { probeSalesCapability } from "../lib/sales-capability";
import { useCompanyOrderScope } from "./company-order-scope";

type Client = { fetch: <T>(path: string) => Promise<T> };
export type OrderSalesContext = { installed: boolean; user_id: string };

/** Auth-only optional capability: no Company or representative directory read.
 * Only route absence is shared by the probe; actor context stays local. */
export function useOrderSalesContext(client: Client, enabled = true) {
  const availability = usePortfolioAvailability(enabled);
  enabled = availability.probe;
  const [state, setState] = useState<{ context: OrderSalesContext | null; loading: boolean; error: string }>({ context: null, loading: enabled, error: "" });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setState({ context: null, loading: true, error: "" });
    let ownRequest: Promise<OrderSalesContext> | undefined;
    void probeSalesCapability(() => ownRequest = client.fetch<OrderSalesContext>("/admin/b2b/sales-representative-context"))
      .then(async available => available ? await (ownRequest ?? client.fetch<OrderSalesContext>("/admin/b2b/sales-representative-context")) : null)
      .then(context => { if (live) setState({ context, loading: false, error: "" }); })
      .catch(cause => { if (live) setState({ context: null, loading: false, error: cause.message || coreLabel("The portfolio could not be loaded.") }); });
    return () => { live = false; };
  }, [client, enabled]);
  return enabled ? state : { context: null, loading: availability.loading, error: "" };
}

export function orderSalesFilter(available: boolean, fixedCompanyId?: string) {
  if (!available || fixedCompanyId) return undefined;
  return {
    key: "portfolio", label: coreLabel("Portfolio"), type: "select" as const,
    multiple: false, searchable: false,
    options: [{ value: "all", label: coreLabel("All orders") }, { value: "mine", label: coreLabel("My orders") }],
  };
}
export function useOrderSalesFilter(client: Client) {
  useCoreLocale();
  const fixedCompanyId = useCompanyOrderScope();
  const { context } = useOrderSalesContext(client, !fixedCompanyId);
  return orderSalesFilter(Boolean(context?.installed), fixedCompanyId);
}
