import { Text } from "@medusajs/ui"
import { useCommerceSpace } from "../../../providers/commerce-space-provider"
import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { useLoaderData, useParams } from "react-router-dom"

import { useCampaign } from "../../../hooks/api/campaigns"
import { CampaignBudget } from "./components/campaign-budget"
import { CampaignGeneralSection } from "./components/campaign-general-section"
import { CampaignPromotionSection } from "./components/campaign-promotion-section"
import { ConfigurableCampaignPromotionSection } from "./components/campaign-promotion-section/configurable-campaign-promotion-section"
import { CampaignSpend } from "./components/campaign-spend"
import { campaignLoader } from "./loader"

import { PermissionGuard } from "../../../components/common/permission-guard"
import { TwoColumnPageSkeleton } from "../../../components/common/skeleton"
import {
  LayoutComposer,
  detailPageDefaultEntries,
} from "../../../components/layout-composer"
import { useFeatureFlag } from "../../../providers/feature-flag-provider"
import { CampaignConfigurationSection } from "./components/campaign-configuration-section"
import { CAMPAIGN_DETAIL_FIELDS } from "./constants"

export const CampaignDetail = () => {
  const initialData = useLoaderData() as Awaited<
    ReturnType<typeof campaignLoader>
  >

  const { space } = useCommerceSpace()
  const { id } = useParams()
  const isViewConfigEnabled = useFeatureFlag("view_configurations")
  const { campaign, isLoading, isError, error } = useCampaign(
    id!,
    { fields: CAMPAIGN_DETAIL_FIELDS },
    { initialData }
  )

  if (isLoading || !campaign) {
    return (
      <TwoColumnPageSkeleton
        mainSections={2}
        sidebarSections={3}
        showJSON
        showMetadata
      />
    )
  }

  if (isError) {
    throw error
  }

  return (
    <LayoutComposer
      widgetsZonePrefix="campaign.details"
      preferredLayoutId={CORE_LAYOUT_IDS.TWO_COLUMN}
      data={campaign}
      sections={{
        main: (
          <>
            <LayoutComposer.Entry id="CampaignGeneralSection">
              <CampaignGeneralSection campaign={campaign} />
              {space === "b2b" && <Text size="small" className="text-ui-fg-subtle">Company eligibility is configured on each promotion in this campaign. The campaign controls the shared budget and dates.</Text>}
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="CampaignPromotionSection">
              <PermissionGuard permission="promotion:read">
                {isViewConfigEnabled ? (
                  <ConfigurableCampaignPromotionSection campaign={campaign} />
                ) : (
                  <CampaignPromotionSection campaign={campaign} />
                )}
              </PermissionGuard>
            </LayoutComposer.Entry>
            {detailPageDefaultEntries(campaign)}
          </>
        ),
        side: (
          <>
            <LayoutComposer.Entry id="CampaignConfigurationSection">
              <CampaignConfigurationSection campaign={campaign} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="CampaignSpend">
              <CampaignSpend campaign={campaign} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="CampaignBudget">
              <CampaignBudget campaign={campaign} />
            </LayoutComposer.Entry>
          </>
        ),
      }}
    />
  )
}
