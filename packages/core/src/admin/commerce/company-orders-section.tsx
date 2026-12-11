import { lazy, Suspense } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Skeleton } from "@medusajs/ui";
const NativeSection = lazy(async () => {
  const { CompanyOrdersSection: Section, queryClient } = await import("./screens.js");
  return { default: ({ companyId }: { companyId: string }) => <QueryClientProvider client={queryClient}><PermissionGuard permission="order:read"><Section companyId={companyId} /></PermissionGuard></QueryClientProvider> };
});
/** Core-owned native table, reusable in the optional Dashboard or native Admin. */
export const CompanyOrdersSection = ({ companyId }: { companyId: string }) => (
  <Suspense fallback={<Skeleton className="h-40 w-full" />}><NativeSection companyId={companyId} /></Suspense>
);
