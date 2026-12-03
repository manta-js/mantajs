import { FetchError } from "@medusajs/js-sdk"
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
import { returnsQueryKeys } from "./returns"

const EXCHANGES_QUERY_KEY = "exchanges" as const
export const exchangesQueryKeys = queryKeysFactory(EXCHANGES_QUERY_KEY)

export const useExchange = (
  id: string,
  query?: HttpTypes.AdminExchangeListParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminExchangeResponse,
      FetchError,
      HttpTypes.AdminExchangeResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryFn: async () => sdk.admin.exchange.retrieve(id, query),
    queryKey: scope(exchangesQueryKeys.detail(id, query)),
    ...options,
  })

  return { ...data, ...rest }
}

export const useExchanges = (
  query?: HttpTypes.AdminExchangeListParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminExchangeListParams,
      FetchError,
      HttpTypes.AdminExchangeListResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryFn: async () => sdk.admin.exchange.list(query),
    queryKey: scope(exchangesQueryKeys.list(query)),
    ...options,
  })

  return { ...data, ...rest }
}

export const useCreateExchange = (
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeResponse,
    FetchError,
    HttpTypes.AdminCreateExchange
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminCreateExchange) =>
      sdk.admin.exchange.create(payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      queryClient.invalidateQueries({
        queryKey: exchangesQueryKeys.lists(),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useCancelExchange = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<HttpTypes.AdminExchangeResponse, FetchError>
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: () => sdk.admin.exchange.cancel(id),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      queryClient.invalidateQueries({
        queryKey: exchangesQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: exchangesQueryKeys.lists(),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useAddExchangeInboundItems = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeReturnResponse,
    FetchError,
    HttpTypes.AdminAddExchangeInboundItems
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminAddExchangeInboundItems) =>
      sdk.admin.exchange.addInboundItems(id, payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useUpdateExchangeInboundItem = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeReturnResponse,
    FetchError,
    HttpTypes.AdminUpdateExchangeInboundItem & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminUpdateExchangeInboundItem & { actionId: string }) => {
      return sdk.admin.exchange.updateInboundItem(id, actionId, payload)
    },
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useRemoveExchangeInboundItem = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeReturnResponse,
    FetchError,
    string
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.exchange.removeInboundItem(id, actionId),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      queryClient.invalidateQueries({
        queryKey: returnsQueryKeys.details(),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useAddExchangeInboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeReturnResponse,
    FetchError,
    HttpTypes.AdminExchangeAddInboundShipping
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminExchangeAddInboundShipping) =>
      sdk.admin.exchange.addInboundShipping(id, payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useUpdateExchangeInboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeReturnResponse,
    FetchError,
    HttpTypes.AdminExchangeUpdateInboundShipping & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminExchangeUpdateInboundShipping & { actionId: string }) =>
      sdk.admin.exchange.updateInboundShipping(id, actionId, payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useDeleteExchangeInboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeReturnResponse,
    FetchError,
    string
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.exchange.deleteInboundShipping(id, actionId),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useAddExchangeOutboundItems = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeResponse,
    FetchError,
    HttpTypes.AdminAddExchangeOutboundItems
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminAddExchangeOutboundItems) =>
      sdk.admin.exchange.addOutboundItems(id, payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useUpdateExchangeOutboundItems = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeResponse,
    FetchError,
    HttpTypes.AdminUpdateExchangeOutboundItem & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminUpdateExchangeOutboundItem & { actionId: string }) => {
      return sdk.admin.exchange.updateOutboundItem(id, actionId, payload)
    },
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useRemoveExchangeOutboundItem = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeResponse,
    FetchError,
    string
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.exchange.removeOutboundItem(id, actionId),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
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

export const useAddExchangeOutboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeResponse,
    FetchError,
    HttpTypes.AdminExchangeAddOutboundShipping
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminExchangeAddOutboundShipping) =>
      sdk.admin.exchange.addOutboundShipping(id, payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useUpdateExchangeOutboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangePreviewResponse,
    FetchError,
    HttpTypes.AdminExchangeUpdateOutboundShipping & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminExchangeUpdateOutboundShipping & { actionId: string }) =>
      sdk.admin.exchange.updateOutboundShipping(id, actionId, payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useDeleteExchangeOutboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeResponse,
    FetchError,
    string
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.exchange.deleteOutboundShipping(id, actionId),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useExchangeConfirmRequest = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeResponse,
    FetchError,
    HttpTypes.AdminRequestExchange
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminRequestExchange) =>
      sdk.admin.exchange.request(id, payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: returnsQueryKeys.all,
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      queryClient.invalidateQueries({
        queryKey: exchangesQueryKeys.lists(),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useCancelExchangeRequest = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminExchangeDeleteResponse,
    FetchError
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: () => sdk.admin.exchange.cancelRequest(id),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      queryClient.invalidateQueries({
        queryKey: exchangesQueryKeys.details(),
      })
      queryClient.invalidateQueries({
        queryKey: exchangesQueryKeys.lists(),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}
