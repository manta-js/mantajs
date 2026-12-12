import { HttpTypes } from "@medusajs/types"
import { i18n } from "../components/utilities/i18n"

export enum PromotionStatus {
  SCHEDULED = "SCHEDULED",
  EXPIRED = "EXPIRED",
  ACTIVE = "ACTIVE",
  INACTIVE = "INACTIVE",
  DRAFT = "DRAFT",
}

export type StatusColors = "grey" | "orange" | "green" | "red" | "grey"
export type StatusMap = Record<string, [StatusColors, string]>
/** Resolve labels when the status is rendered. Core may load these native
 * screens before the host's translation resources are initialized. */
export const promotionStatusMap: StatusMap = {
  get [PromotionStatus.ACTIVE](): [StatusColors, string] { return ["green", i18n.t("statuses.active")] },
  get [PromotionStatus.INACTIVE](): [StatusColors, string] { return ["red", i18n.t("statuses.inactive")] },
  get [PromotionStatus.DRAFT](): [StatusColors, string] { return ["grey", i18n.t("statuses.draft")] },
  get [PromotionStatus.SCHEDULED](): [StatusColors, string] {
    return ["orange", `${i18n.t("promotions.fields.campaign")} ${i18n.t("statuses.scheduled").toLowerCase()}`]
  },
  get [PromotionStatus.EXPIRED](): [StatusColors, string] {
    return ["red", `${i18n.t("promotions.fields.campaign")} ${i18n.t("statuses.expired").toLowerCase()}`]
  },
}

export const getPromotionStatus = (promotion: HttpTypes.AdminPromotion) => {
  const date = new Date()
  const campaign = promotion.campaign

  if (!campaign) {
    return promotionStatusMap[promotion.status!.toUpperCase()]
  }

  if (campaign.starts_at && new Date(campaign.starts_at!) > date) {
    return promotionStatusMap[PromotionStatus.SCHEDULED]
  }

  const campaignBudget = campaign.budget
  // For per-attribute budgets, `used` aggregates usage across all attribute
  // values while `limit` applies to each attribute value individually, so
  // comparing them cannot tell whether the budget is exhausted.
  const isPerAttributeBudget =
    campaignBudget?.type === "use_by_attribute" ||
    campaignBudget?.type === "spend_by_attribute"
  const overBudget =
    campaignBudget &&
    !isPerAttributeBudget &&
    campaignBudget.limit &&
    campaignBudget.used! > campaignBudget.limit!

  if ((campaign.ends_at && new Date(campaign.ends_at) < date) || overBudget) {
    return promotionStatusMap[PromotionStatus.EXPIRED]
  }

  return promotionStatusMap[promotion.status!.toUpperCase()]
}
