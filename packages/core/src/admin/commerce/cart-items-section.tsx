import { lazy, Suspense } from "react";
import { Skeleton } from "@medusajs/ui";
const NativeItems = lazy(async () => ({ default: (await import("./screens.js")).CartItemsSection }));
export const CartItemsSection = ({ cart }: { cart: Record<string, any> }) => <Suspense fallback={<Skeleton className="h-48 w-full" />}><NativeItems cart={cart} /></Suspense>;
