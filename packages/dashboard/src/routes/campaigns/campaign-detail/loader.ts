import { LoaderFunctionArgs } from "react-router-dom"

import { campaignsQueryKeys } from "../../../hooks/api/campaigns"
import { commerceSpaceOfRequest, type CommerceSpaceValue } from "../../../providers/commerce-space-provider"
import { queryClient } from "../../../lib/query-client"
import { CAMPAIGN_DETAIL_FIELDS } from "./constants"

const campaignDetailQuery = (id: string, { sdk, scope }: CommerceSpaceValue) => ({
  queryKey: scope(campaignsQueryKeys.detail(id)),
  queryFn: async () =>
    sdk.admin.campaign.retrieve(id, {
      fields: CAMPAIGN_DETAIL_FIELDS,
    }),
})

export const campaignLoader = async ({ params, request }: LoaderFunctionArgs) => {
  const id = params.id
  const query = campaignDetailQuery(id!, commerceSpaceOfRequest(request))

  return queryClient.ensureQueryData(query)
}
