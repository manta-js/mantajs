import { FetchError } from "@medusajs/js-sdk"
import { HttpTypes } from "@medusajs/types"
import {
  QueryKey,
  useQuery,
  UseQueryOptions,
  keepPreviousData,
} from "@tanstack/react-query"
import { inSpacePlaceholder } from "../../lib/commerce-space/space"
import { queryKeysFactory } from "../../lib/query-key-factory"
import { useCommerceSpace } from "../../providers/commerce-space-provider"

const SEARCH_QUERY_KEY = "search" as const
export const searchQueryKeys = queryKeysFactory(SEARCH_QUERY_KEY)

export const useAdminSearch = (
  query?: HttpTypes.AdminSearchParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminSearchResponse,
      FetchError,
      HttpTypes.AdminSearchResponse,
      QueryKey
    >,
    "queryKey" | "queryFn"
  >
) => {
  // The B2B space sends the request to /admin/b2b/search, whose server
  // counts and paginates the B2B results.
  // The search stays mounted when the page moves between spaces, so it only
  // keeps the previous results of its own space.
  const { sdk, scope } = useCommerceSpace()
  const queryKey = scope(searchQueryKeys.list(query))
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.search.list(query),
    queryKey,
    ...options,
    placeholderData: inSpacePlaceholder(
      queryKey,
      options?.placeholderData ?? keepPreviousData
    ),
  })

  return { ...data, ...rest }
}
