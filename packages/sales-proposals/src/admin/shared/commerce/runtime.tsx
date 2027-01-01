export { usePermissions, PermissionGuard, useDate } from "@medusajs/dashboard/hooks";
import type { Admin, Client } from "@medusajs/js-sdk";
import { createNegotiationSdk } from "./sdk";
export { createNegotiationSdk } from "./sdk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { negotiationScreenPath } from "./paths";

type Runtime = {
  draftId: string;
  archivedOrder?: Record<string, unknown>;
  sdk: { client: Client; admin: Admin };
  scope: (key: unknown[]) => unknown[];
  spacePath: (path: string) => string;
};
const Context = createContext<Runtime | null>(null);

export function NegotiationRuntime({
  negotiationId,
  draftId,
  base,
  archivedOrder,
  children,
}: {
  negotiationId: string;
  draftId: string;
  base: string;
  archivedOrder?: Record<string, unknown>;
  children: ReactNode;
}) {
  const client = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 0,
            gcTime: 0,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
    [negotiationId, draftId],
  );
  const runtime = useMemo(
    () => ({
      draftId,
      sdk: createNegotiationSdk(negotiationId, draftId),
      space: "b2b",
      archivedOrder,
      scope: (key: unknown[]) => [...key, { negotiationId, draftId }],
      spacePath: (path: string) => negotiationScreenPath(path, base, draftId),
    }),
    [negotiationId, draftId, base, archivedOrder],
  );
  useEffect(
    () => () => {
      void client.cancelQueries();
      client.clear();
    },
    [client],
  );
  return (
    <Context.Provider value={runtime}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </Context.Provider>
  );
}
export function useCommerceSpace() {
  const value = useContext(Context);
  if (!value) throw new Error("Negotiation editor requires its scoped runtime");
  return value;
}
export const useSpacePath = () => useCommerceSpace().spacePath;
export const useSpaceDraftColumns = <T,>(columns: T) => columns;
export const useSpaceDraftCreatePage = <T,>(component: T) => component;
export function commerceSpaceOfRequest(request: Request) {
  const match = new URL(request.url).pathname.match(
    /\/sales-proposals\/([^/]+)\/draft\/([^/]+)/,
  );
  if (!match) throw new Error("Missing negotiation scope");
  return {
    sdk: createNegotiationSdk(
      decodeURIComponent(match[1]),
      decodeURIComponent(match[2]),
    ),
  };
}
