import {
  AdminPromotion,
  AdminPromotionRule,
  CreatePromotionRuleDTO,
  PromotionRuleOperatorValues,
} from "@medusajs/types"
import { toast } from "@medusajs/ui"
import { useRouteModal } from "../../../../../../components/modals"
import {
  usePromotionAddRules,
  usePromotionRemoveRules,
  usePromotionUpdateRules,
  useUpdatePromotion,
} from "../../../../../../hooks/api/promotions"
import { RuleTypeValues } from "../../edit-rules"
import { EditRulesForm } from "../edit-rules-form"
import { getRuleValue } from "./utils"
import { RuleWithFormAttributes } from "../rules-form-field"
import { useOfferTargeting } from "../../../../../../hooks/use-offer-targeting"
import { useCommerceSpace } from "../../../../../../providers/commerce-space-provider"
import { useState } from "react"
import type { RuleCommit } from "../../../../../../lib/commerce-space/promotion-rule-commit"

type EditPromotionFormProps = {
  promotion: AdminPromotion
  rules: AdminPromotionRule[]
  ruleType: RuleTypeValues
}

export const EditRulesWrapper = ({
  promotion,
  rules,
  ruleType,
}: EditPromotionFormProps) => {
  const targeting = useOfferTargeting(ruleType === "rules" ? { kind: "promotions", id: promotion.id } : undefined)
  const { space } = useCommerceSpace()
  const trackCommit = space === "b2b" && ruleType === "rules"
  const [commitError, setCommitError] = useState<string>()
  const { handleSuccess } = useRouteModal()
  const { mutateAsync: updatePromotion } = useUpdatePromotion(promotion.id)
  const { mutateAsync: addPromotionRules } = usePromotionAddRules(
    promotion.id,
    ruleType
  )

  const { mutateAsync: removePromotionRules } = usePromotionRemoveRules(
    promotion.id,
    ruleType
  )

  const { mutateAsync: updatePromotionRules, isPending } =
    usePromotionUpdateRules(promotion.id, ruleType)

  const handleSubmit = (
    rulesToRemove?: { id: string; disguised: boolean; attribute: string }[],
    onCommit?: (commit: RuleCommit) => void,
  ) => {
    return async function (data: { rules: RuleWithFormAttributes[] }) {
      if (commitError) throw new Error(commitError)
      await targeting.preflight()
      const commit = (result: RuleCommit) => {
        if (!trackCommit) return
        try { onCommit?.(result) }
        catch (error) { setCommitError((error as Error).message); throw error }
      }
      const applicationMethodData: Record<any, any> = {}
      const { rules: allRules = [] } = data
      const disguisedRules = allRules.filter((rule) => rule.disguised)
      const disguisedRulesToRemove =
        rulesToRemove?.filter((r) => r.disguised) || []

      // For all the rules that were disguised, convert them to actual values in the
      // database, they are currently all under application_method. If more of these are coming
      // up, abstract this away.
      for (const rule of disguisedRules) {
        if (!rule.attribute) {
          continue
        }
        applicationMethodData[rule.attribute] = getRuleValue(rule)
      }

      for (const rule of disguisedRulesToRemove) {
        applicationMethodData[rule.attribute] = null
      }

      // This variable will contain the rules that are actual rule objects, without the disguised
      // objects
      const rulesData = allRules.filter((rule) => !rule.disguised)
      const rulesToCreate: CreatePromotionRuleDTO[] = rulesData.filter(
        (rule) => !("id" in rule)
      )
      const rulesToUpdate = rulesData.filter(
        (rule: { id: string; attribute?: string }) => typeof rule.id === "string" && !(space === "b2b" && rule.attribute === "customer.groups.id")
      )

      try {
        if (Object.keys(applicationMethodData).length) {
          await updatePromotion({
            application_method: applicationMethodData,
          } as any)
        }

        if (rulesToCreate.length) {
          const result = await addPromotionRules({
            rules: rulesToCreate.map((rule) => {
              return {
                attribute: rule.attribute,
                operator: rule.operator,
                values: rule.values,
              } as any
            }),
          })
          if (trackCommit) commit({ created: result.created })
        }

        if (rulesToRemove?.length) {
          await removePromotionRules({
            rule_ids: rulesToRemove.map((r) => r.id).filter(Boolean),
          })
          commit({ removed: rulesToRemove.map(rule => rule.id).filter(Boolean) })
        }

        rulesToUpdate.length &&
          (await updatePromotionRules({
            rules: rulesToUpdate.map((rule: RuleWithFormAttributes) => {
              return {
                id: rule.id!,
                attribute: rule.attribute,
                operator: rule.operator as PromotionRuleOperatorValues,
                values: rule.values as unknown as string | string[],
              }
            }),
          }))
      } catch (e) {
        toast.error((e as Error).message)
        return
      }

      const destination = await targeting.save()
      handleSuccess(destination)
    }
  }

  return (
    <EditRulesForm
      promotion={promotion}
      rules={rules}
      ruleType={ruleType}
      handleSubmit={handleSubmit}
      isSubmitting={isPending}
      targeting={targeting}
      commitError={commitError}
    />
  )
}
