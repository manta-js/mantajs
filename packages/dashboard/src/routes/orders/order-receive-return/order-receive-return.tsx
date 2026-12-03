import type { AdminReturn } from "@medusajs/types"
import { useParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { Button, Heading, Text } from "@medusajs/ui"
import { useEffect, useRef, useState } from "react"

import { useOrder, useOrderPreview } from "../../../hooks/api/orders"
import { RouteDrawer } from "../../../components/modals"
import { OrderReceiveReturnForm } from "./components/order-receive-return-form"
import {
  useAddReceiveItems,
  useInitiateReceiveReturn,
  useReturn,
} from "../../../hooks/api/returns"

export function OrderReceiveReturn() {
  const { id, return_id } = useParams()
  const { t } = useTranslation()

  /**
   * HOOKS
   */

  const { order } = useOrder(id!, { fields: "+currency_code,*items" })
  const { order: preview, refetch: refetchPreview } = useOrderPreview(id!)
  const { return: orderReturn } = useReturn(return_id ?? "", {
    fields: "*items.item,*items.item.variant,*items.item.variant.product",
  }) // TODO: fix API needs to return 404 if return not exists and not an empty object

  /**
   * MUTATIONS
   */

  const { mutateAsync: initiateReceiveReturn } = useInitiateReceiveReturn(
    return_id ?? "",
    id ?? ""
  )

  const { mutateAsync: addReceiveItems } = useAddReceiveItems(
    return_id ?? "",
    id ?? ""
  )

  const initialization = useRef<{ key: string; promise: Promise<void> } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ key: string; ready: boolean; error?: Error }>({ key: "", ready: false })
  const key = `${id}:${return_id}`

  useEffect(() => {
    if (!preview || !orderReturn) return
    let active = true
    if (!initialization.current || initialization.current.key !== key) {
      const promise = (async () => {
        const current = await refetchPreview()
        if (current.error) throw current.error
        const returnItems: AdminReturn["items"] = orderReturn.items
        const remainingQuantity = (item: AdminReturn["items"][number]) =>
          Math.max(0, Number(item.quantity) - Number(item.received_quantity || 0))
        const alreadyReceived = () => new Error(t("orders.returns.receive.alreadyReceived", {
          defaultValue: "All requested items have already been received.",
        }))
        if (!returnItems.some(item => remainingQuantity(item) > 0)) throw alreadyReceived()
        const change = current.data?.order.order_change
        if (change) {
          if ((change.change_type as string) !== "return_receive" || change.return_id !== return_id) {
            throw new Error(t("orders.returns.activeChangeError"))
          }
          // Resume the actual pending change after reload; never add its items twice.
          return
        }
        const { return: started } = await initiateReceiveReturn({})
        const pendingItems = started.items.map(item => ({
          id: item.item_id,
          quantity: remainingQuantity(item),
        })).filter(item => item.quantity > 0)
        if (!pendingItems.length) throw alreadyReceived()
        await addReceiveItems({ items: pendingItems })
        const refreshed = await refetchPreview()
        if (refreshed.error) throw refreshed.error
        const currentPreview = refreshed.data?.order
        if ((currentPreview?.order_change?.change_type as string) !== "return_receive" || currentPreview?.order_change?.return_id !== return_id ||
          !pendingItems.every(returnItem => currentPreview?.items.some(item => item.id === returnItem.id &&
            item.actions?.some(action => action.action === "RECEIVE_RETURN_ITEM" && Number(action.details?.quantity) === returnItem.quantity)))) {
          throw new Error(t("orders.returns.activeChangeError"))
        }
      })()
      initialization.current = { key, promise }
    }
    initialization.current.promise.then(
      () => { if (active) setState({ key, ready: true }) },
      error => {
        if (active) setState({ key, ready: false, error: error instanceof Error ? error : new Error(t("errorBoundary.defaultTitle")) })
      }
    )
    return () => { active = false }
  }, [key, preview, orderReturn, attempt, refetchPreview, initiateReceiveReturn, addReceiveItems, t])

  const ready = order && orderReturn && preview && state.key === key && state.ready

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <Heading>
          {t("orders.returns.receive.title", {
            returnId: return_id?.slice(-7),
          })}
        </Heading>
      </RouteDrawer.Header>
      {state.key === key && state.error ? (
        <div role="alert" className="p-6">
          <Text>{state.error.message}</Text>
          <Button onClick={() => {
            initialization.current = null
            setState({ key, ready: false })
            setAttempt(value => value + 1)
          }}>{t("actions.retry", { defaultValue: "Retry" })}</Button>
        </div>
      ) : !ready ? <Text role="status" className="p-6">{t("general.loading", { defaultValue: "Loading..." })}</Text> : null}
      {ready && (
        <OrderReceiveReturnForm
          order={order}
          orderReturn={orderReturn}
          preview={preview}
        />
      )}
    </RouteDrawer>
  )
}
