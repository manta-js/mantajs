import { useCallback } from "react"
import { useLocation } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { useQueryClient } from "@tanstack/react-query"
import { ordersQueryKeys } from "@medusajs/dashboard/hooks"
import type { OrderPaymentsAdapterProps } from "@mantajs/dashboard/lib"
import { OrderBankTransfer, useOrderBankTransfer, bankLabel } from "@mantajs/bank-transfer/ui"
import { bankTransferPaymentPresentation } from "./bank-transfer-payment-presentation"

/** Selected at build time only in application compositions that install Bank. */
export default function BankTransferPaymentsAdapter({ order, children }: OrderPaymentsAdapterProps) {
  const { pathname } = useLocation()
  useTranslation() // Keep the provider annotation in the native Admin's active language.
  const queryClient = useQueryClient()
  const companyContext = /^\/b2b\/orders\//.test(pathname)
  const resource = useOrderBankTransfer({ orderId: order.id, companyContext })
  const onChanged = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ordersQueryKeys.details() }),
      queryClient.invalidateQueries({ queryKey: ordersQueryKeys.preview(order.id) }),
    ])
  }, [order.id, queryClient])
  const detail = resource.error ? null : resource.detail
  const presentation = bankTransferPaymentPresentation(order, detail, bankLabel("Bank transfer"), `${bankLabel("Bank transfer")} · ${bankLabel("Manual offline")}`)
  return children({
    ...presentation,
    content: <OrderBankTransfer key={`${companyContext}:${order.id}`} orderId={order.id}
      companyContext={companyContext} resource={resource} embedded onChanged={onChanged} />,
  })
}
