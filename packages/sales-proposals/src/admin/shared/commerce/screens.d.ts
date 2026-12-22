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
  archivedOrder?: Record<string, unknown>;
  children: ReactNode;
}>;
export const CompanyShippingAddress: ComponentType;
export const NativeProposalActivity: ComponentType<{
  activities: {id: string; title: ReactNode; timestamp: string; children?: ReactNode}[];
  children?: ReactNode;
}>;
