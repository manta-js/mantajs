import { LoaderFunctionArgs } from "react-router-dom"

import { reservationItemsQueryKeys } from "../../../hooks/api/reservations"
import { queryClient } from "../../../lib/query-client"
import {
  CommerceSpaceValue,
  commerceSpaceOfRequest,
} from "../../../providers/commerce-space-provider"

const reservationDetailQuery = (
  id: string,
  { sdk, scope }: CommerceSpaceValue
) => ({
  queryKey: scope(reservationItemsQueryKeys.detail(id)),
  queryFn: async () => sdk.admin.reservation.retrieve(id),
})

export const reservationItemLoader = async ({
  params,
  request,
}: LoaderFunctionArgs) => {
  const id = params.id
  const query = reservationDetailQuery(id!, commerceSpaceOfRequest(request))

  return queryClient.ensureQueryData(query)
}
