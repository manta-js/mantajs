import { isBusinessOnlyPromotion } from "../../../../../lib/commerce-space/promotion-targeting"
import { zodResolver } from "@hookform/resolvers/zod"
import { AdminCampaign, AdminPromotion } from "@medusajs/types"
import { Button, RadioGroup, Text, toast } from "@medusajs/ui"
import { useEffect } from "react"
import { useForm, useWatch } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as zod from "zod"
import { Form } from "../../../../../components/common/form"
import { RouteDrawer, useRouteModal } from "../../../../../components/modals"
import { KeyboundForm } from "../../../../../components/utilities/keybound-form"
import { useUpdatePromotion } from "../../../../../hooks/api/promotions"
import { CreateCampaignFormFields } from "../../../../campaigns/common/components/create-campaign-form-fields"
import { CampaignDetails } from "./campaign-details"
import { useCommerceSpace } from "../../../../../providers/commerce-space-provider"
import { useComboboxData } from "../../../../../hooks/use-combobox-data"
import { Combobox } from "../../../../../components/inputs/combobox"
import { useCampaign } from "../../../../../hooks/api/campaigns"
import { useDocumentDirection } from "../../../../../hooks/use-document-direction"

type EditPromotionFormProps = {
  promotion: AdminPromotion
}

const EditPromotionSchema = zod.object({
  campaign_id: zod.string().optional().nullable(),
  campaign_choice: zod.enum(["none", "existing"]).optional(),
})

export const AddCampaignPromotionFields = ({
  form,
  withNewCampaign = true,
  promotionCurrencyCode,
  businessOnly = true,
  unavailableCampaignId,
}: {
  form: any
  withNewCampaign?: boolean
  promotionCurrencyCode?: string
  businessOnly?: boolean
  unavailableCampaignId?: string
}) => {
  const { sdk, scope, space } = useCommerceSpace()
  const { t } = useTranslation()
  const direction = useDocumentDirection()
  const blockedContext = space === "b2b" && !businessOnly

  const watchCampaignId = useWatch({
    control: form.control,
    name: "campaign_id",
  })

  const watchCampaignChoice = useWatch({
    control: form.control,
    name: "campaign_choice",
  })

  const campaignsCombobox = useComboboxData({
    queryFn: (params) =>
      sdk.admin.campaign.list({
        ...params,
      }),
    queryKey: scope(["campaigns"]),
    enabled: !blockedContext,
    selectedValue: watchCampaignId && watchCampaignId !== unavailableCampaignId ? watchCampaignId : undefined,
    getOptions: (data) =>
      data.campaigns.map((campaign) => ({
        label: campaign.name.toUpperCase(),
        value: campaign.id,
        disabled:
          campaign.budget?.currency_code?.length > 0 &&
          campaign.budget?.currency_code?.toLowerCase() !==
            promotionCurrencyCode?.toLowerCase(), // also cannot add promotion which doesn't have currency defined to a campaign with a currency amount budget
      })),
  })

  const { campaign: selectedCampaign } = useCampaign(
    watchCampaignId as string,
    undefined,
    {
      enabled: !!watchCampaignId && watchCampaignId !== unavailableCampaignId && !blockedContext,
    }
  )

  return (
    <div className="flex flex-col gap-y-8">
      {unavailableCampaignId && <Text size="small" role="status">The current campaign is unavailable in this purchase context. Choose an available campaign or proceed without one.</Text>}
      {blockedContext && <Text size="small">Set business-only company availability on this promotion before choosing a business campaign.</Text>}
      <Form.Field
        control={form.control}
        name="campaign_choice"
        render={({ field }) => {
          return (
            <Form.Item>
              <Form.Label>{t("promotions.fields.campaign")}</Form.Label>

              <Form.Control>
                <RadioGroup
                  dir={direction}
                  className="grid grid-cols-1 gap-3"
                  {...field}
                  value={field.value}
                  onValueChange={field.onChange}
                >
                  <RadioGroup.ChoiceBox
                    value={"none"}
                    label={t("promotions.form.campaign.none.title")}
                    description={t("promotions.form.campaign.none.description")}
                  />

                  <RadioGroup.ChoiceBox
                    value={"existing"}
                    disabled={blockedContext}
                    label={t("promotions.form.campaign.existing.title")}
                    description={t(
                      "promotions.form.campaign.existing.description"
                    )}
                  />

                  {withNewCampaign && (
                    <RadioGroup.ChoiceBox
                      value={"new"}
                      label={t("promotions.form.campaign.new.title")}
                      description={t(
                        "promotions.form.campaign.new.description"
                      )}
                    />
                  )}
                </RadioGroup>
              </Form.Control>

              <Form.ErrorMessage />
            </Form.Item>
          )
        }}
      />

      {watchCampaignChoice === "existing" && (
        <Form.Field
          control={form.control}
          name="campaign_id"
          render={({ field: { onChange, ...field } }) => {
            return (
              <Form.Item>
                <Form.Label tooltip={t("campaigns.fields.campaign_id.hint")}>
                  {t("promotions.form.campaign.existing.title")}
                </Form.Label>

                <Form.Control>
                  <Combobox
                    dir={direction}
                    options={campaignsCombobox.options}
                    searchValue={campaignsCombobox.searchValue}
                    onSearchValueChange={campaignsCombobox.onSearchValueChange}
                    onChange={onChange}
                    {...field}
                  ></Combobox>
                </Form.Control>

                <Form.ErrorMessage />
              </Form.Item>
            )
          }}
        />
      )}

      {watchCampaignChoice === "new" && (
        <CreateCampaignFormFields form={form} fieldScope="campaign." />
      )}

      <CampaignDetails campaign={selectedCampaign as AdminCampaign} />
    </div>
  )
}

export const AddCampaignPromotionForm = ({
  promotion,
}: EditPromotionFormProps) => {
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()
  const { campaign } = promotion

  const originalId = campaign?.id

  const form = useForm<zod.infer<typeof EditPromotionSchema>>({
    defaultValues: {
      campaign_id: campaign?.id,
      campaign_choice: campaign?.id ? "existing" : "none",
    },
    resolver: zodResolver(EditPromotionSchema),
  })

  const { setValue } = form

  const { mutateAsync, isPending } = useUpdatePromotion(promotion.id)
  const handleSubmit = form.handleSubmit(async (data) => {
    await mutateAsync(
      { campaign_id: data.campaign_id },
      {
        onSuccess: () => {
          toast.success(t("promotions.campaign.edit.successToast"))
          handleSuccess()
        },
        onError: (e) => {
          toast.error(e.message)
        },
      }
    )
  })

  const watchCampaignChoice = useWatch({
    control: form.control,
    name: "campaign_choice",
  })

  useEffect(() => {
    if (watchCampaignChoice === "none") {
      setValue("campaign_id", null)
    }

    if (watchCampaignChoice === "existing") {
      setValue("campaign_id", originalId)
    }
  }, [watchCampaignChoice, setValue, originalId])

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm
        onSubmit={handleSubmit}
        className="flex size-full flex-col overflow-hidden"
      >
        <RouteDrawer.Body className="size-full overflow-auto">
          <AddCampaignPromotionFields
            form={form}
            withNewCampaign={false}
            businessOnly={isBusinessOnlyPromotion(promotion)}
            unavailableCampaignId={(campaign as (AdminCampaign & { manta_context_warning?: string }) | null)?.manta_context_warning ? campaign?.id : undefined}
            promotionCurrencyCode={promotion.application_method?.currency_code}
          />
        </RouteDrawer.Body>

        <RouteDrawer.Footer>
          <div className="flex items-center justify-end gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary">
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>

            <Button size="small" type="submit" isLoading={isPending}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}
