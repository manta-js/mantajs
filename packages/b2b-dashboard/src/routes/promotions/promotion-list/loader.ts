import { HttpTypes } from "@medusajs/types"
import { QueryClient } from "@tanstack/react-query"
import { LoaderFunctionArgs } from "react-router-dom"
import { promotionsQueryKeys } from "../../../hooks/api/promotions"
import { queryClient } from "../../../lib/query-client"
import {
  CommerceSpaceValue,
  commerceSpaceOfRequest,
} from "../../../providers/commerce-space-provider"

const params = {
  limit: 20,
  offset: 0,
}

const promotionsListQuery = ({ sdk, scope }: CommerceSpaceValue) => ({
  queryKey: scope(promotionsQueryKeys.list(params)),
  queryFn: async () => sdk.admin.promotion.list(params),
})

export const promotionsLoader = (client: QueryClient) => {
  return async ({ request }: LoaderFunctionArgs) => {
    const query = promotionsListQuery(commerceSpaceOfRequest(request))

    return (
      queryClient.getQueryData<HttpTypes.AdminPromotionListResponse>(
        query.queryKey
      ) ?? (await client.fetchQuery(query))
    )
  }
}
