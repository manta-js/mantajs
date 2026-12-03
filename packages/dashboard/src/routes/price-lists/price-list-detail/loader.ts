import { LoaderFunctionArgs } from "react-router-dom"
import { priceListsQueryKeys } from "../../../hooks/api/price-lists"
import { queryClient } from "../../../lib/query-client"
import {
  CommerceSpaceValue,
  commerceSpaceOfRequest,
} from "../../../providers/commerce-space-provider"

const pricingDetailQuery = (id: string, { sdk, scope }: CommerceSpaceValue) => ({
  queryKey: scope(priceListsQueryKeys.detail(id)),
  queryFn: async () => sdk.admin.priceList.retrieve(id),
})

export const pricingLoader = async ({ params, request }: LoaderFunctionArgs) => {
  const id = params.id
  const query = pricingDetailQuery(id!, commerceSpaceOfRequest(request))

  return queryClient.ensureQueryData(query)
}
