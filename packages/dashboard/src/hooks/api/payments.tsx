import { HttpTypes } from "@medusajs/types"
import {
  QueryKey,
  useMutation,
  UseMutationOptions,
  useQuery,
  UseQueryOptions,
} from "@tanstack/react-query"
import { useCommerceSpace } from "../../providers/commerce-space-provider"
import { queryClient } from "../../lib/query-client"
import { queryKeysFactory } from "../../lib/query-key-factory"
import { ordersQueryKeys } from "./orders"
import { FetchError } from "@medusajs/js-sdk"

const PAYMENT_QUERY_KEY = "payment" as const
export const paymentQueryKeys = queryKeysFactory(PAYMENT_QUERY_KEY)

const PAYMENT_PROVIDERS_QUERY_KEY = "payment_providers" as const
export const paymentProvidersQueryKeys = queryKeysFactory(
  PAYMENT_PROVIDERS_QUERY_KEY
)

export const usePaymentProviders = (
  query?: HttpTypes.AdminGetPaymentProvidersParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminGetPaymentProvidersParams,
      FetchError,
      HttpTypes.AdminPaymentProviderListResponse,
      QueryKey
    >,
    "queryKey" | "queryFn"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryFn: async () => sdk.admin.payment.listPaymentProviders(query),
    queryKey: scope(paymentProvidersQueryKeys.list(query)),
    ...options,
  })

  return { ...data, ...rest }
}

export const usePayment = (
  id: string,
  query?: HttpTypes.AdminPaymentFilters,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminPaymentResponse,
      FetchError,
      HttpTypes.AdminPaymentResponse,
      QueryKey
    >,
    "queryKey" | "queryFn"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.payment.retrieve(id, query),
    queryKey: scope(paymentQueryKeys.detail(id)),
    ...options,
  })

  return { ...data, ...rest }
}

export const useCapturePayment = (
  orderId: string,
  paymentId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminPaymentResponse,
    FetchError,
    HttpTypes.AdminCapturePayment
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload) => sdk.admin.payment.capture(paymentId, payload),
    ...options,
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useRefundPayment = (
  orderId: string,
  paymentId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminPaymentResponse,
    FetchError,
    HttpTypes.AdminRefundPayment
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload) => sdk.admin.payment.refund(paymentId, payload),
    ...options,
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}
