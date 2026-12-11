import { zodResolver } from "@hookform/resolvers/zod"
import { AdminPromotion, AdminPromotionRule } from "@medusajs/types"
import { Button, toast } from "@medusajs/ui"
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
}

export const EditRulesForm = ({
  promotion,
  ruleType,
  handleSubmit,
  isSubmitting,
  targeting,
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
    try { await handleSubmit(rulesToRemove)(data) }
    catch (error) { toast.error((error as Error).message) }
  })

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm
        onSubmit={handleFormSubmit}
        className="flex h-full flex-col"
      >
        <RouteDrawer.Body>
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

            <Button size="small" type="submit" disabled={targeting.loading || !!targeting.error} isLoading={isSubmitting || form.formState.isSubmitting}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}
