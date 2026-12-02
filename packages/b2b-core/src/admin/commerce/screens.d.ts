import type { QueryClient } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import type { LoaderFunction, UIMatch } from "react-router-dom";

export const queryClient: QueryClient;
export const screens: Record<string, {
  Component: ComponentType;
  Breadcrumb?: ComponentType<UIMatch>;
  loader?: LoaderFunction;
  promotionsLoader?: (client: QueryClient) => LoaderFunction;
  handle?: { breadcrumb?: (match: UIMatch) => ReactNode };
}>;
