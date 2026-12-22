import type { PermissionGuard } from "@medusajs/dashboard/hooks";
import type { QueryClient } from "@tanstack/react-query";
import type { ComponentType, ComponentProps, ReactNode } from "react";
import type { LoaderFunction, UIMatch } from "react-router-dom";

export const queryClient: QueryClient;
export const sdk: import("@medusajs/js-sdk").default;
export const CompanyOrdersSection: ComponentType<{ companyId: string }>;
export const screens: Record<string, {
  Component: ComponentType;
  Breadcrumb?: ComponentType<UIMatch>;
  loader?: LoaderFunction;
  promotionsLoader?: (client: QueryClient) => LoaderFunction;
  handle?: { breadcrumb?: (match: UIMatch) => ReactNode; permissions?: ComponentProps<typeof PermissionGuard>["permissions"]; requireAll?: boolean };
}>;

export const customerCells: {
  AccountCell: ComponentType<{ hasAccount: boolean }>;
  NameCell: ComponentType<{ firstName?: string | null; lastName?: string | null }>;
  FirstSeenCell: ComponentType<{ createdAt?: string | Date | null }>;
};

export const CompanyMetadataSections: ComponentType<{ data: Record<string, any>; canUpdate: boolean }>;
export const CompanyMetadataEditor: ComponentType<{ kind: "companies" | "company-groups" }>;

export const NativeInvitationTable: ComponentType<{
  rows: Record<string, any>[]; count: number; loading: boolean;
  columns: { id: string; header: string; render: (row: any) => ReactNode }[];
  filters: { key: string; label: string; type: "select"; searchable?: boolean; multiple?: boolean; options: { value: string; label: string }[] }[];
  queryObject: Record<string, unknown>; navigateTo: (row: any) => string; emptyMessage: string; prefix?: string;
}>;


export const NativeRemoteTable: ComponentType<{
  rows: Record<string, any>[]; count: number; loading: boolean; columns: any[];
  filters?: any[]; orderBy?: { key: string; label: string }[]; prefix?: string; search?: boolean;
  queryObject: Record<string, unknown>; onRowClick?: (row: any) => void; navigateTo?: (row: any) => string;
  emptyState?: { title?: string; message?: string }; afterFilter?: ReactNode;
}>;

export const CartItemsSection: ComponentType<{ cart: Record<string, any>; children?: ReactNode }>;

export const NativeCartActivity: ComponentType<{ activities: any[]; children?: ReactNode }>;
