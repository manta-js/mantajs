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

const CLAIMS_QUERY_KEY = "claims" as const
export const claimsQueryKeys = queryKeysFactory(CLAIMS_QUERY_KEY)

export const useClaim = (
  id: string,
  query?: HttpTypes.AdminClaimListParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminClaimResponse,
      FetchError,
      HttpTypes.AdminClaimResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryFn: async () => sdk.admin.claim.retrieve(id, query),
    queryKey: scope(claimsQueryKeys.detail(id, query)),
    ...options,
  })

  return { ...data, ...rest }
}

export const useClaims = (
  query?: HttpTypes.AdminClaimListParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminClaimListParams,
      FetchError,
      HttpTypes.AdminClaimListResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryFn: async () => sdk.admin.claim.list(query),
    queryKey: scope(claimsQueryKeys.list(query)),
    ...options,
  })

  return { ...data, ...rest }
}

export const useCreateClaim = (
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimResponse,
    FetchError,
    HttpTypes.AdminCreateClaim
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminCreateClaim) =>
      sdk.admin.claim.create(payload),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      queryClient.invalidateQueries({
        queryKey: claimsQueryKeys.lists(),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useCancelClaim = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<HttpTypes.AdminClaimResponse, FetchError>
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: () => sdk.admin.claim.cancel(id),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      queryClient.invalidateQueries({
        queryKey: claimsQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: claimsQueryKeys.lists(),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useAddClaimItems = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimResponse,
    FetchError,
    HttpTypes.AdminAddClaimItems
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminAddClaimItems) =>
      sdk.admin.claim.addItems(id, payload),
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

export const useUpdateClaimItems = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimResponse,
    FetchError,
    HttpTypes.AdminUpdateClaimItem & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminUpdateClaimItem & { actionId: string }) => {
      return sdk.admin.claim.updateItem(id, actionId, payload)
    },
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

export const useRemoveClaimItem = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminReturnResponse,
    FetchError,
    string
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.return.removeReturnItem(id, actionId),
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

export const useAddClaimInboundItems = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimReturnPreviewResponse,
    FetchError,
    HttpTypes.AdminAddClaimInboundItems
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload) => sdk.admin.claim.addInboundItems(id, payload),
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

export const useUpdateClaimInboundItem = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimReturnPreviewResponse,
    FetchError,
    HttpTypes.AdminUpdateClaimInboundItem & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminUpdateClaimInboundItem & { actionId: string }) => {
      return sdk.admin.claim.updateInboundItem(id, actionId, payload)
    },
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

export const useRemoveClaimInboundItem = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimReturnPreviewResponse,
    FetchError,
    string
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.claim.removeInboundItem(id, actionId),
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

export const useAddClaimInboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimReturnPreviewResponse,
    FetchError,
    HttpTypes.AdminClaimAddInboundShipping
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminClaimAddInboundShipping) =>
      sdk.admin.claim.addInboundShipping(id, payload),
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

export const useUpdateClaimInboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimPreviewResponse,
    FetchError,
    HttpTypes.AdminClaimUpdateInboundShipping & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminClaimUpdateInboundShipping & { actionId: string }) =>
      sdk.admin.claim.updateInboundShipping(id, actionId, payload),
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

export const useDeleteClaimInboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimReturnPreviewResponse,
    FetchError,
    string
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.claim.deleteInboundShipping(id, actionId),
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

export const useAddClaimOutboundItems = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimResponse,
    FetchError,
    HttpTypes.AdminAddClaimOutboundItems
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminAddClaimOutboundItems) =>
      sdk.admin.claim.addOutboundItems(id, payload),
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

export const useUpdateClaimOutboundItems = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimResponse,
    FetchError,
    HttpTypes.AdminUpdateClaimOutboundItem & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminUpdateClaimOutboundItem & { actionId: string }) => {
      return sdk.admin.claim.updateOutboundItem(id, actionId, payload)
    },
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

export const useRemoveClaimOutboundItem = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<HttpTypes.AdminClaimResponse, FetchError, string>
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.claim.removeOutboundItem(id, actionId),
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

export const useAddClaimOutboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimResponse,
    FetchError,
    HttpTypes.AdminClaimAddOutboundShipping
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminClaimAddOutboundShipping) =>
      sdk.admin.claim.addOutboundShipping(id, payload),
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

export const useUpdateClaimOutboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimPreviewResponse,
    FetchError,
    HttpTypes.AdminClaimUpdateOutboundShipping & { actionId: string }
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: ({
      actionId,
      ...payload
    }: HttpTypes.AdminClaimUpdateOutboundShipping & { actionId: string }) =>
      sdk.admin.claim.updateOutboundShipping(id, actionId, payload),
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

export const useDeleteClaimOutboundShipping = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<HttpTypes.AdminClaimResponse, FetchError, string>
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (actionId: string) =>
      sdk.admin.claim.deleteOutboundShipping(id, actionId),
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

export const useClaimConfirmRequest = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<
    HttpTypes.AdminClaimResponse,
    FetchError,
    HttpTypes.AdminRequestClaim
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload: HttpTypes.AdminRequestClaim) =>
      sdk.admin.claim.request(id, payload),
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
        queryKey: claimsQueryKeys.lists(),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useCancelClaimRequest = (
  id: string,
  orderId: string,
  options?: UseMutationOptions<HttpTypes.AdminClaimDeleteResponse, FetchError>
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: () => sdk.admin.claim.cancelRequest(id),
    ...options,
    onSuccess: (data: any, variables: any, context: any, mutationContext) => {
      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.details(),
      })

      queryClient.invalidateQueries({
        queryKey: ordersQueryKeys.preview(orderId),
      })

      queryClient.invalidateQueries({
        queryKey: claimsQueryKeys.details(),
      })
      queryClient.invalidateQueries({
        queryKey: claimsQueryKeys.lists(),
      })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}
