import { LoaderFunctionArgs } from "react-router-dom"
import { promotionsQueryKeys } from "../../../hooks/api/promotions"
import { queryClient } from "../../../lib/query-client"
import {
  CommerceSpaceValue,
  commerceSpaceOfRequest,
} from "../../../providers/commerce-space-provider"

const promotionDetailQuery = (
  id: string,
  { sdk, scope }: CommerceSpaceValue
) => ({
  queryKey: scope(promotionsQueryKeys.detail(id)),
  queryFn: async () => sdk.admin.promotion.retrieve(id),
})

export const promotionLoader = async ({
  params,
  request,
}: LoaderFunctionArgs) => {
  const id = params.id
  const query = promotionDetailQuery(id!, commerceSpaceOfRequest(request))

  return queryClient.ensureQueryData(query)
}
