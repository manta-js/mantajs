import { useMutation, UseMutationOptions } from "@tanstack/react-query"

import { queryKeysFactory } from "../../lib/query-key-factory"

import { HttpTypes } from "@medusajs/types"
import { useCommerceSpace } from "../../providers/commerce-space-provider"
import { queryClient } from "../../lib/query-client"
import { ordersQueryKeys } from "./orders"
import { FetchError } from "@medusajs/js-sdk"

const FULFILLMENTS_QUERY_KEY = "fulfillments" as const
export const fulfillmentsQueryKeys = queryKeysFactory(FULFILLMENTS_QUERY_KEY)

export const useCreateFulfillment = (
  options?: UseMutationOptions<any, FetchError, any>
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: any) => sdk.admin.fulfillment.create(payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({ queryKey: fulfillmentsQueryKeys.lists() })
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.all,
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useCancelFulfillment = (
  id: string,
  options?: UseMutationOptions<any, FetchError, any>
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: () => sdk.admin.fulfillment.cancel(id),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({ queryKey: fulfillmentsQueryKeys.lists() })
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.all,
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useCreateFulfillmentShipment = (
  fulfillmentId: string,
  options?: UseMutationOptions<
    { fulfillment: HttpTypes.AdminFulfillment },
    FetchError,
    HttpTypes.AdminCreateFulfillmentShipment
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminCreateFulfillmentShipment) =>
      sdk.admin.fulfillment.createShipment(fulfillmentId, payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.all,
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}
