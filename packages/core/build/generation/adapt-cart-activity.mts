/** Expose the genuine native presentation without replacing its Order data hook. */
export function adaptNativeCartActivity(source: string) {
  for (const name of ["OrderActivityItem", "OrderActivityCollapsible"]) {
    const marker = `const ${name} = (`;
    if (source.split(marker).length !== 2) throw Error(`Native activity component changed: ${name}`);
    source = source.replace(marker, `export ${marker}`);
  }
  const replace = (target: string, value: string) => {
    if (source.split(target).length !== 2) throw Error("Native order timeline changed: " + target);
    source = source.replace(target, value);
  };
  replace("const items = useActivityItems(order)", `return <NativeOrderActivityHost orderId={order.id}>
      {(additional, placedAt, placedTotal) => <TimelineItems order={order} additional={additional} placedAt={placedAt} placedTotal={placedTotal} />}
    </NativeOrderActivityHost>
  }
  const TimelineItems = ({ order, additional, placedAt, placedTotal }: OrderTimelineProps & { additional: Activity[]; placedAt?: string; placedTotal?: number }) => {
    const items = useActivityItems(order, additional, placedAt, placedTotal)`);
  replace("const useActivityItems = (order: ExtendedOrder)", "const useActivityItems = (order: ExtendedOrder, additional: Activity[], placedAt?: string, placedTotal?: number)");
  // A converted draft keeps its native ID and all of its pre-order changes.
  // Filter before sorting/collapsing, without hiding any subsequent edits.
  replace("const sortedActivities = items.sort(", `const placedTime = placedAt ? Date.parse(placedAt) : NaN
    const orderItems = Number.isFinite(placedTime)
      ? items.filter(item => item.timestamp != null && new Date(item.timestamp).getTime() >= placedTime)
      : items
    const sortedActivities = orderItems.sort(`);
  replace("timestamp: initialOrder.created_at,", "timestamp: placedAt ?? initialOrder.created_at,");
  replace("getStylizedAmount(initialOrder.total, initialOrder.currency_code)", "getStylizedAmount(placedTotal ?? initialOrder.total, initialOrder.currency_code)");
  replace("return [...sortedActivities]", `if (!additional.length) return sortedActivities
    return [...sortedActivities, ...additional].sort((a,b) =>
      new Date(b.timestamp ?? 0).getTime() - new Date(a.timestamp ?? 0).getTime())`);
  replace("    initialOrder,\n    payments,", "    initialOrder,\n    additional,\n    placedAt,\n    placedTotal,\n    payments,");
  return 'import { NativeOrderActivityHost } from "@mantajs/core/admin-draft-host"\n' + source;
}
