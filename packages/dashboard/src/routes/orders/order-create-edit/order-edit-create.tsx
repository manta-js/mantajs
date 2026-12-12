import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useNavigate, useParams } from "react-router-dom"

import { RouteFocusModal } from "../../../components/modals"
import { useOrder, useOrderPreview } from "../../../hooks/api/orders"
import { DEFAULT_FIELDS } from "../order-detail/constants"
import { OrderEditCreateForm } from "./components/order-edit-create-form"
import { useCreateOrderEdit } from "../../../hooks/api/order-edits"
import { useSpacePath } from "../../../providers/commerce-space-provider"
import { useOrderChangeIntent } from "../../../hooks/use-order-change-intent"

export const OrderEditCreate = () => {
  const spacePath = useSpacePath()
  const { id } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()

  const { order } = useOrder(id!, {
    fields: DEFAULT_FIELDS,
  })

  const { order: preview, isFetchedAfterMount, isFetching, error: previewError } = useOrderPreview(id!, undefined, { refetchOnMount: "always" })
  const { mutateAsync: createOrderEdit } = useCreateOrderEdit(order?.id ?? "")

  useOrderChangeIntent({
    orderId: order?.id === id ? id : undefined,
    preview,
    previewReady: isFetchedAfterMount && !isFetching && !previewError,
    changeType: "edit",
    create: async () => {
      await createOrderEdit({
        order_id: preview!.id,
      })
    },
    onActiveChange: () => {
      navigate(spacePath(`/orders/${preview!.id}`), { replace: true })
      toast.error(t("orders.edits.activeChangeError"))
    },
    onError: error => {
      toast.error(
        error instanceof Error ? error.message : t("errorBoundary.defaultTitle")
      )
      navigate(spacePath(`/orders/${preview!.id}`), { replace: true })
    },
  })

  if (previewError) throw previewError

  return (
    <RouteFocusModal>
      {isFetchedAfterMount && !isFetching && preview?.order_change?.change_type === "edit" && order && (
        <OrderEditCreateForm order={order} preview={preview} />
      )}
    </RouteFocusModal>
  )
}
