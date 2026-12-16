type NativePayment = { id: string; provider_id?: string }
type NativeSession = { id: string; provider_id?: string; status?: string }
type Collection = { payments?: NativePayment[]; payment_sessions?: NativeSession[] }
type Order = { id: string; payment_collections?: Collection[] | null }
type BankDetail = {
  order?: { id?: string }
  bank_transfer?: {
    order_id?: string
    payment_collections?: Collection[]
    receipts?: { payment_id?: string | null }[]
  } | null
}
const isBankProvider = (provider?: string) => !!provider && provider.startsWith("pp_bank-transfer_")

/** Labels are attached only to real native IDs, never inferred from System Default. */
export function bankTransferPaymentPresentation(order: Order, detail: BankDetail | null, label: string, manualLabel: string) {
  const paymentLabels: Record<string, string> = {}
  const handledPendingSessionIds: string[] = []
  const handledPaymentIds: string[] = []
  const state = detail?.bank_transfer
  if (!state || detail?.order?.id !== order.id || state.order_id !== order.id) {
    return { paymentLabels, handledPendingSessionIds, handledPaymentIds }
  }
  const nativePayments = (order.payment_collections ?? []).flatMap(collection => collection.payments ?? [])
  const nativePaymentById = new Map(nativePayments.map(payment => [payment.id, payment]))
  for (const payment of nativePayments) if (isBankProvider(payment.provider_id)) { paymentLabels[payment.id] = label; handledPaymentIds.push(payment.id) }
  for (const receipt of state.receipts ?? []) {
    if (receipt.payment_id && nativePaymentById.has(receipt.payment_id)) paymentLabels[receipt.payment_id] = isBankProvider(nativePaymentById.get(receipt.payment_id)?.provider_id) ? label : manualLabel
  }
  for (const collection of state.payment_collections ?? []) {
    for (const session of collection.payment_sessions ?? []) {
      if (session.status === "pending_authorization" && isBankProvider(session.provider_id)) handledPendingSessionIds.push(session.id)
    }
  }
  return { paymentLabels, handledPendingSessionIds, handledPaymentIds }
}
