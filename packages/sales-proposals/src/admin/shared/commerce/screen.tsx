import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Skeleton } from "@medusajs/ui";
import { lazy, Suspense } from "react";
import { Outlet, useOutletContext, useParams } from "react-router-dom";

export function negotiationScreen(
  name: string,
  kind: "sales-proposals",
) {
  const Screen = lazy(async () => {
    const { screens, NegotiationRuntime, CompanyShippingAddress } =
      await import("./screens.js");
    const Component =
      name === "draftShippingAddress"
        ? CompanyShippingAddress
        : screens[name].Component;
    return {
      default: ({
        negotiationId,
        draftId,
      }: {
        negotiationId: string;
        draftId: string;
      }) =>
        name === "draftDetail" || name === "draftItems" ? (
          <NegotiationRuntime
            negotiationId={negotiationId}
            draftId={draftId}
            base={`/b2b/${kind}/${negotiationId}`}
          >
            {name === "draftItems" ? <Component /> : <Outlet />}
          </NegotiationRuntime>
        ) : (
          <Component />
        ),
    };
  });
  return function NegotiationScreen() {
    const { negotiation_id, id: routeId } = useParams();
    const proposal = useOutletContext<{draftId: string} | null>();
    const id = name === "draftItems" ? proposal?.draftId : routeId;
    if (!negotiation_id || !id) throw new Error("Missing negotiation or draft");
    return (
      <PermissionGuard permission={name === "draftDetail" ? "order:read" : "order:update"}>
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <Screen negotiationId={negotiation_id} draftId={id} />
        </Suspense>
      </PermissionGuard>
    );
  };
}
