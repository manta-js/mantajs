import { lazy, Suspense, type ReactNode } from "react";
import { Skeleton } from "@medusajs/ui";
const NativeActivity = lazy(async () => ({ default: (await import("./screens.js")).NativeCartActivity }));
export const CartActivitySection = ({ activities, children }: { activities: any[]; children?: ReactNode }) => <Suspense fallback={<Skeleton className="h-48 w-full" />}><NativeActivity activities={activities}>{children}</NativeActivity></Suspense>;
