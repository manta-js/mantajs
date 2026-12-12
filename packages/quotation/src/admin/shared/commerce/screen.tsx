import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { Skeleton, Button, Text, Container } from "@medusajs/ui";
import { lazy, Suspense } from "react";
import { Link, useParams } from "react-router-dom";

export function negotiationScreen(
  name: string,
  kind: "sales-proposals" | "quote-requests",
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
        name === "draftDetail" ? (
          <NegotiationRuntime
            negotiationId={negotiationId}
            draftId={draftId}
            base={`/b2b/${kind}/${negotiationId}`}
          >
            <Component />
          </NegotiationRuntime>
        ) : (
          <Component />
        ),
    };
  });
  return function NegotiationScreen() {
    const { t } = useTranslation();
    const { negotiation_id, id } = useParams();
    if (!negotiation_id || !id) throw new Error("Missing negotiation or draft");
    return (
      <PermissionGuard permission={name === "draftDetail" ? "order:read" : "order:update"}>
        {name === "draftDetail" && (
          <Container className="mb-4 flex items-center justify-between">
            <Text size="small">
              {t("b2b.negotiations.revisionInProgressHint", "Revision in progress. Publish from the negotiation when ready.")}
            </Text>
            <Button size="small" variant="secondary" asChild>
              <Link to={`/b2b/${kind}/${negotiation_id}`}>
                {t("b2b.negotiations.backToNegotiation", "Back to negotiation")}
              </Link>
            </Button>
          </Container>
        )}
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <Screen negotiationId={negotiation_id} draftId={id} />
        </Suspense>
      </PermissionGuard>
    );
  };
}
