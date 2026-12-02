import { useTranslation } from "react-i18next"
import { RouteFocusModal } from "../../../components/modals"
import { CreatePromotionForm } from "./components/create-promotion-form/create-promotion-form"

export const PromotionCreate = () => {
  const { i18n } = useTranslation()
  return (
    <RouteFocusModal>
      <RouteFocusModal.Title asChild>
        <span className="sr-only">{i18n.t("promotions.createPromotionTitle", { defaultValue: "Create Promotion" })}</span>
      </RouteFocusModal.Title>
      <CreatePromotionForm />
    </RouteFocusModal>
  )
}
