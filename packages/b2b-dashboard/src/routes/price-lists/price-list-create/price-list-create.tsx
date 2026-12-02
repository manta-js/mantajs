import { useTranslation } from "react-i18next"
import { RouteFocusModal } from "../../../components/modals"
import { usePriceListCurrencyData } from "../common/hooks/use-price-list-currency-data"
import { PriceListCreateForm } from "./components/price-list-create-form"

export const PriceListCreate = () => {
  const { i18n } = useTranslation()
  const { isReady, regions, currencies, pricePreferences } =
    usePriceListCurrencyData()

  return (
    <RouteFocusModal>
      <RouteFocusModal.Title asChild>
        <span className="sr-only">{i18n.t("priceLists.create.header", { defaultValue: "Create Price List" })}</span>
      </RouteFocusModal.Title>
      {isReady && (
        <PriceListCreateForm
          regions={regions}
          currencies={currencies}
          pricePreferences={pricePreferences}
        />
      )}
    </RouteFocusModal>
  )
}
