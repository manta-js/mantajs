import type { AdminOrder } from "@medusajs/types"
import type { ReactNode } from "react"

/** Optional host presentation. Native payment/refund actions remain the default. */
export type OrderPaymentsPresentation = {
  content?: ReactNode
  paymentLabels?: Readonly<Record<string, string>>
  handledPendingSessionIds?: readonly string[]
  handledPaymentIds?: readonly string[]
}

export type OrderPaymentsAdapterProps = {
  order: AdminOrder
  children: (presentation: OrderPaymentsPresentation) => ReactNode
}
