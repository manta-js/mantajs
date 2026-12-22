import type { ReactNode } from "react";
import { lazy, Suspense } from "react";
import { Skeleton } from "@medusajs/ui";
const NativeItems = lazy(async () => ({ default: (await import("./screens.js")).CartItemsSection }));
export const CartItemsSection = ({ cart, children }: { cart: Record<string, any>; children?: ReactNode }) => <Suspense fallback={<Skeleton className="h-48 w-full" />}><NativeItems cart={cart}>{children}</NativeItems></Suspense>;
