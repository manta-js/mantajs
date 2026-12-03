import { LoaderFunctionArgs } from "react-router-dom"

import { ordersQueryKeys } from "../../../hooks/api/orders"
import { queryClient } from "../../../lib/query-client"
import {
  CommerceSpaceValue,
  commerceSpaceOfRequest,
} from "../../../providers/commerce-space-provider"
import { DEFAULT_FIELDS } from "./constants"

const orderDetailQuery = (id: string, { sdk, scope }: CommerceSpaceValue) => ({
  queryKey: scope(ordersQueryKeys.detail(id)),
  queryFn: async () =>
    sdk.admin.order.retrieve(id, {
      fields: DEFAULT_FIELDS,
    }),
})

export const orderLoader = async ({ params, request }: LoaderFunctionArgs) => {
  const id = params.id
  const query = orderDetailQuery(id!, commerceSpaceOfRequest(request))

  return queryClient.ensureQueryData(query)
}
