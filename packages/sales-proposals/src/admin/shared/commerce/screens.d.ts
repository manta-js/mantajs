import type { ComponentType, ReactNode } from "react";
import type { LoaderFunction } from "react-router-dom";
export const screens: Record<
  string,
  { Component: ComponentType; loader?: LoaderFunction }
>;
export const NegotiationRuntime: ComponentType<{
  negotiationId: string;
  draftId: string;
  base: string;
  children: ReactNode;
}>;
export const CompanyShippingAddress: ComponentType;
