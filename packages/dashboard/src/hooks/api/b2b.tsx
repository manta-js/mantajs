import { useEffect } from "react"
import { FetchError } from "@medusajs/js-sdk"
import {
  MutationOptions,
  QueryKey,
  useMutation,
  useQuery,
  UseQueryOptions,
} from "@tanstack/react-query"

import { sdk } from "../../lib/client"
import {
  CommerceMode,
  SalesDeskSettings,
  commerceMenuState,
} from "../../lib/commerce-space/space"
import { queryClient } from "../../lib/query-client"
import { queryKeysFactory } from "../../lib/query-key-factory"

export type AdminCommerceSettingsResponse = {
  commerce: { mode: CommerceMode }
  capabilities?: { sales_representative: boolean }
}

const COMMERCE_SETTINGS_PATH = "/admin/b2b/settings/commerce"

export const commerceSettingsQueryKeys = queryKeysFactory(
  "b2b-commerce-settings" as const
)

/**
 * The commerce mode of the store, as stored by the Manta Core plugin. A 404
 * means the plugin is not installed.
 */
export const useCommerceSettings = (
  options?: Omit<
    UseQueryOptions<
      AdminCommerceSettingsResponse,
      FetchError,
      AdminCommerceSettingsResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { data, ...rest } = useQuery({
    queryFn: () =>
      sdk.client.fetch<AdminCommerceSettingsResponse>(COMMERCE_SETTINGS_PATH),
    queryKey: commerceSettingsQueryKeys.details(),
    ...options,
  })

  return { ...data, ...rest }
}

/** Whether the menus show the B2B space, and in which commerce mode. */
export const useCommerceMenuState = () => {
  const { commerce, status, error } = useCommerceSettings()
  return commerceMenuState({
    status,
    mode: commerce?.mode,
    errorStatus: error?.status,
  })
}

// Only enabled intake shortcuts depend on settings. Existing proposals
// remain reachable from the parent while settings load or if they fail.
export const useSalesDeskMenu = (enabled: boolean) => {
  const { data, refetch, isError } = useQuery({
    queryKey: ["b2b-sales-desk", "settings"],
    queryFn: ({ signal }) =>
      sdk.client.fetch<{sales_proposals: SalesDeskSettings}>(
        "/admin/b2b/settings/sales-proposals", { signal }
      ),
    enabled,
    retry: false,
  })
  useEffect(() => {
    if (!enabled) return
    const refresh = () => { void refetch() }
    window.addEventListener("manta:sales-desk-settings-changed", refresh)
    return () => window.removeEventListener("manta:sales-desk-settings-changed", refresh)
  }, [enabled, refetch])
  return enabled && !isError ? data?.sales_proposals : undefined
}

export const useUpdateCommerceSettings = (
  options?: MutationOptions<
    AdminCommerceSettingsResponse,
    FetchError,
    { mode: CommerceMode }
  >
) => {
  return useMutation({
    ...options,
    mutationFn: (payload) =>
      sdk.client.fetch<AdminCommerceSettingsResponse>(COMMERCE_SETTINGS_PATH, {
        method: "POST",
        body: payload,
      }),
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.setQueryData(commerceSettingsQueryKeys.details(), data)
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}
