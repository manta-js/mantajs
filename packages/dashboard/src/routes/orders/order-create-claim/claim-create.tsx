import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useNavigate, useParams } from "react-router-dom"

import { RouteFocusModal } from "../../../components/modals"
import { useClaim, useCreateClaim } from "../../../hooks/api/claims"
import { useOrder, useOrderPreview } from "../../../hooks/api/orders"
import { useReturn } from "../../../hooks/api/returns"
import { DEFAULT_FIELDS } from "../order-detail/constants"
import { ClaimCreateForm } from "./components/claim-create-form"
import { useSpacePath } from "../../../providers/commerce-space-provider"
import { useOrderChangeIntent } from "../../../hooks/use-order-change-intent"

export const ClaimCreate = () => {
  const spacePath = useSpacePath()
  const { id } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()

  const { order } = useOrder(id!, {
    fields: DEFAULT_FIELDS,
  })

  const { order: preview, isFetchedAfterMount, isFetching, error: previewError } = useOrderPreview(id!, undefined, { refetchOnMount: "always" })
  const { mutateAsync: createClaim } = useCreateClaim(order?.id ?? "")

  const activeClaimId = useOrderChangeIntent({
    orderId: order?.id === id ? id : undefined,
    preview,
    previewReady: isFetchedAfterMount && !isFetching && !previewError,
    changeType: "claim",
    create: async () => {
      const { claim: createdClaim } = await createClaim({
        order_id: preview!.id,
        type: "replace",
      })
      return createdClaim.id
    },
    onActiveChange: () => {
      navigate(spacePath(`/orders/${preview!.id}`), { replace: true })
      toast.error(t("orders.claims.activeChangeError"))
    },
    onError: error => {
      toast.error(
        error instanceof Error ? error.message : t("errorBoundary.defaultTitle")
      )
      navigate(spacePath(`/orders/${preview!.id}`), { replace: true })
    },
  })

  const { claim } = useClaim(activeClaimId!, undefined, {
    enabled: !!activeClaimId,
  })
  const { return: orderReturn } = useReturn(claim?.return_id!, undefined, {
    enabled: !!claim?.return_id,
  })

  if (previewError) throw previewError

  return (
    <RouteFocusModal>
      {claim && preview && order && (
        <ClaimCreateForm
          order={order}
          claim={claim}
          preview={preview}
          orderReturn={orderReturn}
        />
      )}
    </RouteFocusModal>
  )
}
