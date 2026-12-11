import { HttpTypes } from "@medusajs/types"
import { FetchError } from "@medusajs/js-sdk"
import {
  QueryKey,
  useMutation,
  UseMutationOptions,
  useQuery,
  UseQueryOptions,
} from "@tanstack/react-query"
import { useCommerceSpace } from "../../providers/commerce-space-provider"
import { inSpacePlaceholder } from "../../lib/commerce-space/space"
import { queryClient } from "../../lib/query-client"
import { queryKeysFactory } from "../../lib/query-key-factory"
import { campaignsQueryKeys } from "./campaigns"

const PROMOTIONS_QUERY_KEY = "promotions" as const
export const promotionsQueryKeys = {
  ...queryKeysFactory(PROMOTIONS_QUERY_KEY),
  // TODO: handle invalidations properly
  listRules: (
    id: string | null,
    ruleType: string,
    query?: HttpTypes.AdminGetPromotionRuleParams
  ) => [PROMOTIONS_QUERY_KEY, id, ruleType, query],
  listRuleAttributes: (
    ruleType: string,
    promotionType?: string,
    applicationMethodTargetType?: string
  ) => [
    PROMOTIONS_QUERY_KEY,
    ruleType,
    promotionType,
    applicationMethodTargetType,
  ],
  listRuleValues: (
    ruleType: string,
    ruleValue: string,
    query: HttpTypes.AdminGetPromotionsRuleValueParams
  ) => [PROMOTIONS_QUERY_KEY, ruleType, ruleValue, query],
}

export const usePromotion = (
  id: string,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminPromotionResponse,
      FetchError,
      HttpTypes.AdminPromotionResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryKey: scope(promotionsQueryKeys.detail(id)),
    queryFn: async () => sdk.admin.promotion.retrieve(id),
    ...options,
  })

  return { ...data, ...rest }
}

export const usePromotionRules = (
  id: string | null,
  ruleType: string,
  query?: HttpTypes.AdminGetPromotionRuleParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminPromotionRuleListResponse,
      FetchError,
      HttpTypes.AdminPromotionRuleListResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryKey: scope(promotionsQueryKeys.listRules(id, ruleType, query)),
    queryFn: async () => sdk.admin.promotion.listRules(id, ruleType, query),
    ...options,
  })

  return { ...data, ...rest }
}

export const usePromotions = (
  query?: HttpTypes.AdminGetPromotionsParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminPromotionListResponse,
      FetchError,
      HttpTypes.AdminPromotionListResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const queryKey = scope(promotionsQueryKeys.list(query))
  const { data, ...rest } = useQuery({
    queryKey,
    queryFn: async () => sdk.admin.promotion.list(query),
    ...options,
    placeholderData: inSpacePlaceholder(queryKey, options?.placeholderData),
  })

  return { ...data, ...rest }
}

export const usePromotionRuleAttributes = (
  ruleType: string,
  promotionType?: string,
  applicationMethodTargetType?: string,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminRuleAttributeOptionsListResponse,
      FetchError,
      HttpTypes.AdminRuleAttributeOptionsListResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryKey: scope(promotionsQueryKeys.listRuleAttributes(
      ruleType,
      promotionType,
      applicationMethodTargetType
    )),
    queryFn: async () =>
      sdk.admin.promotion.listRuleAttributes(
        ruleType,
        promotionType,
        applicationMethodTargetType
      ),
    ...options,
  })

  return { ...data, ...rest }
}

export const usePromotionRuleValues = (
  ruleType: string,
  ruleValue: string,
  query?: HttpTypes.AdminGetPromotionsRuleValueParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminRuleValueOptionsListResponse,
      FetchError,
      HttpTypes.AdminRuleValueOptionsListResponse,
      QueryKey
    >,
    "queryFn" | "queryKey"
  >
) => {
  const { sdk, scope } = useCommerceSpace()
  const { data, ...rest } = useQuery({
    queryKey: scope(promotionsQueryKeys.listRuleValues(
      ruleType,
      ruleValue,
      query || {}
    )),
    queryFn: async () =>
      sdk.admin.promotion.listRuleValues(ruleType, ruleValue, query),
    ...options,
  })

  return { ...data, ...rest }
}

export const useDeletePromotion = (
  id: string,
  options?: UseMutationOptions<
    HttpTypes.DeleteResponse<"promotion">,
    FetchError,
    void
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: () => sdk.admin.promotion.delete(id),
    ...options,
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.invalidateQueries({ queryKey: promotionsQueryKeys.lists() })
      queryClient.invalidateQueries({
        queryKey: promotionsQueryKeys.detail(id),
      })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useCreatePromotion = (
  options?: UseMutationOptions<
    HttpTypes.AdminPromotionResponse,
    FetchError,
    HttpTypes.AdminCreatePromotion
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload) => sdk.admin.promotion.create(payload),
    ...options,
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.invalidateQueries({ queryKey: promotionsQueryKeys.lists() })
      queryClient.invalidateQueries({ queryKey: campaignsQueryKeys.lists() })
      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const useUpdatePromotion = (
  id: string,
  options?: UseMutationOptions<
    HttpTypes.AdminPromotionResponse,
    FetchError,
    HttpTypes.AdminUpdatePromotion
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload) => sdk.admin.promotion.update(id, payload),
    ...options,
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.invalidateQueries({ queryKey: promotionsQueryKeys.all })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const usePromotionAddRules = (
  id: string,
  ruleType: string,
  options?: UseMutationOptions<
    HttpTypes.AdminPromotionRuleBatchResponse,
    FetchError,
    HttpTypes.BatchAddPromotionRulesReq
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload) =>
      // Medusa2.23.1's addRules SDK alias is typed as AdminPromotionResponse,
      // but its native batch handler returns AdminPromotionRuleBatchResponse.
      sdk.client.fetch<HttpTypes.AdminPromotionRuleBatchResponse>(`/admin/promotions/${encodeURIComponent(id)}/${ruleType}/batch`, {
        method: "POST", body: { create: payload.rules },
      }),
    ...options,
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.invalidateQueries({ queryKey: promotionsQueryKeys.all })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const usePromotionRemoveRules = (
  id: string,
  ruleType: string,
  options?: UseMutationOptions<
    HttpTypes.AdminPromotionResponse,
    FetchError,
    HttpTypes.BatchRemovePromotionRulesReq
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload) =>
      sdk.admin.promotion.removeRules(id, ruleType, payload),
    ...options,
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.invalidateQueries({ queryKey: promotionsQueryKeys.all })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}

export const usePromotionUpdateRules = (
  id: string,
  ruleType: string,
  options?: UseMutationOptions<
    HttpTypes.AdminPromotionResponse,
    FetchError,
    HttpTypes.BatchUpdatePromotionRulesReq
  >
) => {
  const { sdk } = useCommerceSpace()
  return useMutation({
    mutationFn: (payload) =>
      sdk.admin.promotion.updateRules(id, ruleType, payload),
    ...options,
    onSuccess: (data, variables, context, mutationContext) => {
      queryClient.invalidateQueries({ queryKey: promotionsQueryKeys.all })

      return options?.onSuccess?.(data, variables, context, mutationContext)
    },
  })
}
