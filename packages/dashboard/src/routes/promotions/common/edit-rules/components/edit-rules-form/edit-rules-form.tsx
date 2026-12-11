import { zodResolver } from "@hookform/resolvers/zod"
import { AdminPromotion, AdminPromotionRule } from "@medusajs/types"
import { Button, Text, toast } from "@medusajs/ui"
import { reconcileCreatedRules, type RuleCommit } from "../../../../../../lib/commerce-space/promotion-rule-commit"
import { useEffect, useState } from "react"
import type { useOfferTargeting } from "../../../../../../hooks/use-offer-targeting"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { RouteDrawer } from "../../../../../../components/modals"
import { KeyboundForm } from "../../../../../../components/utilities/keybound-form"
import { RuleTypeValues } from "../../edit-rules"
import { RulesFormField } from "../rules-form-field"
import { EditRules, EditRulesType } from "./form-schema"

type EditPromotionFormProps = {
  promotion: AdminPromotion
  rules: AdminPromotionRule[]
  ruleType: RuleTypeValues
  handleSubmit: any
  isSubmitting: boolean
  targeting: ReturnType<typeof useOfferTargeting>
  commitError?: string
}

export const EditRulesForm = ({
  promotion,
  ruleType,
  handleSubmit,
  isSubmitting,
  targeting,
  commitError,
}: EditPromotionFormProps) => {
  const { t } = useTranslation()
  const [rulesToRemove, setRulesToRemove] = useState([])

  const form = useForm<EditRulesType>({
    defaultValues: {
      company_availability_changed: false,
      rules: [],
      type: promotion.type,
      application_method: {
        target_type: promotion.application_method?.target_type,
      },
    },
    resolver: zodResolver(EditRules),
  })

  useEffect(() => {
    // Keep Company-only edits in the native unsaved-change guard too.
    form.setValue("company_availability_changed", targeting.dirty, { shouldDirty: true })
  }, [form, targeting.dirty])
  const handleFormSubmit = form.handleSubmit(async data => {
    const onCommit = ({ created, removed }: RuleCommit) => {
      if (created) form.setValue("rules", reconcileCreatedRules(form.getValues("rules"), created), { shouldDirty: true })
      if (removed) setRulesToRemove(previous => previous.filter((rule: { id: string }) => !removed.includes(rule.id)))
    }
    try { await handleSubmit(rulesToRemove, onCommit)(data) }
    catch (error) { toast.error((error as Error).message) }
  })

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm
        onSubmit={handleFormSubmit}
        className="flex flex-1 flex-col overflow-hidden"
      >
        <RouteDrawer.Body className="flex flex-1 flex-col gap-y-8 overflow-y-auto">
          {commitError && <Text size="small" role="alert" className="text-ui-fg-error">{commitError}</Text>}
          {ruleType === "rules" && targeting.fields}
          <RulesFormField
            form={form as any}
            ruleType={ruleType}
            setRulesToRemove={setRulesToRemove}
            rulesToRemove={rulesToRemove}
            promotion={promotion}
            formType="edit"
          />
        </RouteDrawer.Body>

        <RouteDrawer.Footer>
          <div className="flex items-center justify-end gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary" disabled={isSubmitting}>
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>

            <Button size="small" type="submit" disabled={!!commitError || targeting.loading || !!targeting.error} isLoading={isSubmitting || form.formState.isSubmitting}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}
