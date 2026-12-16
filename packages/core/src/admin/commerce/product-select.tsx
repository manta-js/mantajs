import { lazy, Suspense } from "react";
import { Skeleton } from "@medusajs/ui";

export type NativeProductSelectTableProps = {
  selectedIds: string[];
  disabledIds?: string[];
  onSelectionChange: (ids: string[]) => void;
  prefix?: string;
};
const NativeTable = lazy(async () => {
  const { NativeProductSelectTable } = await import("./product-select-native.js");
  return { default: NativeProductSelectTable };
});
/** The native Draft Add items selector, with persistence owned by its caller. */
export function NativeProductSelectTable(props: NativeProductSelectTableProps) {
  return <Suspense fallback={<Skeleton className="h-40 w-full" />}><NativeTable {...props} /></Suspense>;
}
