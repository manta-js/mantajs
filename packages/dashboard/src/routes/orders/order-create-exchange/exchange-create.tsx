import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useNavigate, useParams } from "react-router-dom"

import { RouteFocusModal } from "../../../components/modals"
import { useCreateExchange, useExchange } from "../../../hooks/api/exchanges"
import { useOrder, useOrderPreview } from "../../../hooks/api/orders"
import { useReturn } from "../../../hooks/api/returns"
import { DEFAULT_FIELDS } from "../order-detail/constants"
import { ExchangeCreateForm } from "./components/exchange-create-form"
import { useSpacePath } from "../../../providers/commerce-space-provider"
import { useOrderChangeIntent } from "../../../hooks/use-order-change-intent"

export const ExchangeCreate = () => {
  const spacePath = useSpacePath()
  const { id } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()

  const { order } = useOrder(id!, {
    fields: DEFAULT_FIELDS,
  })

  const { order: preview, isFetchedAfterMount, isFetching, error: previewError } = useOrderPreview(id!, undefined, { refetchOnMount: "always" })
  const { mutateAsync: createExchange } = useCreateExchange(order?.id ?? "")

  const activeExchangeId = useOrderChangeIntent({
    orderId: order?.id === id ? id : undefined,
    preview,
    previewReady: isFetchedAfterMount && !isFetching && !previewError,
    changeType: "exchange",
    create: async () => {
      const { exchange: createdExchange } = await createExchange({
        order_id: preview!.id,
      })
      return createdExchange.id
    },
    onActiveChange: () => {
      navigate(spacePath(`/orders/${preview!.id}`), { replace: true })
      toast.error(t("orders.exchanges.activeChangeError"))
    },
    onError: error => {
      toast.error(
        error instanceof Error ? error.message : t("errorBoundary.defaultTitle")
      )
      navigate(spacePath(`/orders/${preview!.id}`), { replace: true })
    },
  })

  const { exchange } = useExchange(activeExchangeId!, undefined, {
    enabled: !!activeExchangeId,
  })

  const { return: orderReturn } = useReturn(exchange?.return_id!, undefined, {
    enabled: !!exchange?.return_id,
  })

  if (previewError) throw previewError

  return (
    <RouteFocusModal>
      {exchange && preview && order && (
        <ExchangeCreateForm
          order={order}
          exchange={exchange}
          preview={preview}
          orderReturn={orderReturn}
        />
      )}
    </RouteFocusModal>
  )
}
