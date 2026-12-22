import { useQuery } from "@tanstack/react-query";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { api } from "./api";

type CommerceSettings = { capabilities?: { sales_representative?: boolean } };

// Native commerce screens mount a separate QueryClient. Read the Dashboard
// query when cached or load it here before contacting an optional route.
// A legacy server or an actor without store:read still uses the actor probe.
export function usePortfolioAvailability(enabled: boolean) {
  const { hasPermission } = usePermissions();
  const canRead = enabled && hasPermission("store:read");
  const { data, isPending } = useQuery({
    queryKey: ["b2b-commerce-settings", "detail"],
    queryFn: () => api<CommerceSettings>("/admin/b2b/settings/commerce"),
    enabled: canRead,
    staleTime: 90_000,
    retry: false,
  });
  return {
    loading: canRead && isPending,
    probe: enabled && !(canRead && isPending) && data?.capabilities?.sales_representative !== false,
  };
}
