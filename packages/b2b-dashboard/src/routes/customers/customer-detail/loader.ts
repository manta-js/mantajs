import { LoaderFunctionArgs } from "react-router-dom"
import { customersQueryKeys } from "../../../hooks/api/customers"
import { queryClient } from "../../../lib/query-client"
import {
  CommerceSpaceValue,
  commerceSpaceOfRequest,
} from "../../../providers/commerce-space-provider"

// Upstream caches this query under the product detail key. The customer key
// keeps a B2B buyer apart from the B2C customer with the same id.
const customerDetailQuery = (id: string, { sdk, scope }: CommerceSpaceValue) => ({
  queryKey: scope(customersQueryKeys.detail(id)),
  queryFn: async () =>
    sdk.admin.customer.retrieve(id, {
      fields: "+*addresses",
    }),
})

export const customerLoader = async ({
  params,
  request,
}: LoaderFunctionArgs) => {
  const id = params.id
  const query = customerDetailQuery(id!, commerceSpaceOfRequest(request))

  return queryClient.ensureQueryData(query)
}
