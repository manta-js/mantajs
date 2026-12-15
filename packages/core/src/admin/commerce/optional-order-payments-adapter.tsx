import * as hostComponents from "@medusajs/dashboard/components";
import type { AdminOrder } from "@medusajs/types";
import type { ComponentType, ReactNode } from "react";

type Presentation = {
  content?: ReactNode;
  paymentLabels?: Readonly<Record<string, string>>;
  handledPendingSessionIds?: readonly string[];
  handledPaymentIds?: readonly string[];
};
type Props = { order: AdminOrder; children: (presentation: Presentation) => ReactNode };

/** An unmodified Medusa host keeps every native payment action. */
export default function OptionalOrderPaymentsAdapter(props: Props) {
  const selected: unknown = Reflect.get(hostComponents, "OrderPaymentsAdapter");
  if (typeof selected !== "function") return props.children({});
  const Adapter = selected as ComponentType<Props>;
  return <Adapter {...props} />;
}
