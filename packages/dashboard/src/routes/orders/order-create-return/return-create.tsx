import { useNavigate, useParams } from "react-router-dom"
import { useTranslation } from "react-i18next"

import { toast } from "@medusajs/ui"

import { RouteFocusModal } from "../../../components/modals"
import { ReturnCreateForm } from "./components/return-create-form"

import { useOrder, useOrderPreview } from "../../../hooks/api/orders"
import { useInitiateReturn, useReturn } from "../../../hooks/api/returns"
import { DEFAULT_FIELDS } from "../order-detail/constants"
import { useSpacePath } from "../../../providers/commerce-space-provider"
import { useOrderChangeIntent } from "../../../hooks/use-order-change-intent"

export const ReturnCreate = () => {
  const spacePath = useSpacePath()
  const { id } = useParams()

  const navigate = useNavigate()
  const { t } = useTranslation()

  const { order } = useOrder(id!, {
    fields: DEFAULT_FIELDS,
  })

  const { order: preview, isFetchedAfterMount, isFetching, error: previewError } = useOrderPreview(id!, undefined, { refetchOnMount: "always" })

  const { mutateAsync: initiateReturn } = useInitiateReturn(order?.id ?? "")

  const activeReturnId = useOrderChangeIntent({
    orderId: order?.id === id ? id : undefined,
    preview,
    previewReady: isFetchedAfterMount && !isFetching && !previewError,
    changeType: "return_request",
    create: async () => {
      const { return: orderReturn } = await initiateReturn({
        order_id: order!.id,
      })
      return orderReturn.id
    },
    onActiveChange: () => {
      navigate(spacePath(`/orders/${order!.id}`), { replace: true })
      toast.error(t("orders.returns.activeChangeError"))
    },
    onError: error => {
      navigate(spacePath(`/orders/${order!.id}`), { replace: true })
      toast.error(
        error instanceof Error ? error.message : t("errorBoundary.defaultTitle")
      )
    },
  })

  const { return: activeReturn } = useReturn(activeReturnId ?? "", undefined, {
    enabled: !!activeReturnId,
  })

  if (previewError) throw previewError

  return (
    <RouteFocusModal>
      {activeReturn && preview && order && (
        <ReturnCreateForm
          order={order}
          activeReturn={activeReturn}
          preview={preview}
        />
      )}
    </RouteFocusModal>
  )
}
