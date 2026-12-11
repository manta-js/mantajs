import { lazy, Suspense } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Skeleton } from "@medusajs/ui";
import type { Row } from "../lib/api";
const Sections = lazy(async () => {
  const { CompanyMetadataSections, queryClient } = await import("./screens.js");
  return { default: (props: { data: Row; canUpdate: boolean }) => <QueryClientProvider client={queryClient}><CompanyMetadataSections {...props} /></QueryClientProvider> };
});
const Editor = lazy(async () => {
  const { CompanyMetadataEditor, queryClient } = await import("./screens.js");
  return { default: (props: { kind: "companies" | "company-groups" }) => <QueryClientProvider client={queryClient}><CompanyMetadataEditor {...props} /></QueryClientProvider> };
});
export const CompanyMetadataSections = (props: { data: Row; canUpdate: boolean }) => <Suspense fallback={<Skeleton className="h-20 w-full" />}><Sections {...props} /></Suspense>;
export const CompanyMetadataEditor = (props: { kind: "companies" | "company-groups" }) => <Suspense fallback={<Skeleton className="h-40 w-full" />}><Editor {...props} /></Suspense>;
