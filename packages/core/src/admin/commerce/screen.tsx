import { QueryClientProvider } from "@tanstack/react-query";
import { Skeleton } from "@medusajs/ui";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { lazy, Suspense } from "react";
import { type LoaderFunctionArgs, type UIMatch } from "react-router-dom";

import { commercePermissions } from "./commerce-permissions";

const loadScreens = () => import("./screens.js");

export function commerceScreen(name: string) {
  const Screen = lazy(async () => {
    const { screens, queryClient } = await loadScreens();
    const { Component, handle: nativeHandle } = screens[name];
    const handle = { ...commercePermissions[name], ...nativeHandle };
    return {
      default: () => (
        <QueryClientProvider client={queryClient}>
          {handle?.permissions?.length ? (
            <PermissionGuard
              permissions={handle.permissions}
              requireAll={handle.requireAll ?? true}
            >
              <Component />
            </PermissionGuard>
          ) : (
            <Component />
          )}
        </QueryClientProvider>
      ),
    };
  });
  return {
    handle: { ...commercePermissions[name] },
    Page: () => (
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <Screen />
      </Suspense>
    ),
  };
}

export function commerceDetail(name: string) {
  const screen = commerceScreen(name);
  const Breadcrumb = lazy(async () => {
    const { screens, queryClient } = await loadScreens();
    const { Breadcrumb: Label, handle } = screens[name];
    return {
      default: ({ match }: { match: UIMatch }) => (
        <QueryClientProvider client={queryClient}>
          {Label ? <Label {...match} /> : handle?.breadcrumb?.(match)}
        </QueryClientProvider>
      ),
    };
  });
  return {
    ...screen,
    loader: async (args: LoaderFunctionArgs) => {
      const { screens, queryClient } = await loadScreens();
      const { loader, promotionsLoader } = screens[name];
      return (loader ?? promotionsLoader?.(queryClient))?.(args) ?? null;
    },
    handle: {
      ...screen.handle,
      breadcrumb: (match: UIMatch) => (
        <Suspense fallback={null}>
          <Breadcrumb match={match} />
        </Suspense>
      ),
    },
  };
}

export async function refreshCommerceScreens() {
  const { queryClient } = await loadScreens();
  await queryClient.invalidateQueries();
}
