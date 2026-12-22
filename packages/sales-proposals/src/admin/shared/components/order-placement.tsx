import type { OrderActivityProps } from "@mantajs/core/admin-draft-host";
import { Skeleton } from "@medusajs/ui";
import { useResource } from "../lib/api";
import { orderPlacement } from "../lib/order-placement";

export function ProposalOrderPlacement({ orderId, children }: OrderActivityProps) {
  const { data, loading } = useResource(
    "/admin/b2b/sales-proposals?order_id=" + encodeURIComponent(orderId),
  );
  if (loading) return <Skeleton className="h-20 w-full" />;
  const placement = orderPlacement(orderId, data?.sales_proposals ?? []);
  return <>{children([], placement?.at, placement?.total)}</>;
}
