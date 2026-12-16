import { lazy, Suspense, type ReactNode } from "react";
import { Skeleton } from "@medusajs/ui";
import { NativeDraftDetailHost } from "@mantajs/core/admin-draft-host";

type DocumentScope = {
  negotiationId: string;
  draftId: string;
  base: string;
};

// Keep the screen and scoped runtime in the same generated module: the native
// hooks must consume that module's own SDK/cache context, as in the editor.
// Products, totals and company/buyer identity all remain native components.
const NativeDraftDocument = lazy(async () => {
  const { screens, NegotiationRuntime } = await import("../commerce/screens.js");
  const Screen = screens.draftDetail.Component;
  return {
    default: (scope: DocumentScope) => (
      <NegotiationRuntime {...scope}>
        <Screen />
      </NegotiationRuntime>
    ),
  };
});

export function ProposalDocument({
  negotiationId,
  draftId,
  base,
  heading,
  mainAfter,
  sidebarAfter,
  summaryAfter,
}: DocumentScope & {
  heading: ReactNode;
  mainAfter: ReactNode;
  sidebarAfter: ReactNode;
  summaryAfter?: ReactNode;
}) {
  return (
    <NativeDraftDetailHost
      draftId={draftId}
      heading={heading}
      mainAfter={mainAfter}
      sidebarAfter={sidebarAfter}
      summaryAfter={summaryAfter}
      readOnly
    >
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <NativeDraftDocument negotiationId={negotiationId} draftId={draftId} base={base} />
      </Suspense>
    </NativeDraftDetailHost>
  );
}
