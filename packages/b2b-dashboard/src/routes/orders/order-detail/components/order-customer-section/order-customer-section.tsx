import { Container, Heading } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { ArrowPath, CurrencyDollar, Envelope, FlyingBox } from "@medusajs/icons"
import {
  ActionGroup,
  ActionMenu,
} from "../../../../../components/common/action-menu"
import { CustomerInfo } from "../../../../../components/common/customer-info"
import { HttpTypes } from "@medusajs/types"

type OrderCustomerSectionProps = {
  order: HttpTypes.AdminOrder
}

export const OrderCustomerSection = ({ order }: OrderCustomerSectionProps) => {
  return (
    <Container className="divide-y p-0">
      <Header />
      <CustomerInfo.ID data={order} />
      <CustomerInfo.Contact data={order} />
      <CustomerInfo.Company data={order} />
      <CustomerInfo.Addresses data={order} />
    </Container>
  )
}

const Header = () => {
  const { t } = useTranslation()


  const canTransfer = true
  const canUpdateAddresses = true

  const groups: ActionGroup[] = []

  if (canTransfer) {
    groups.push({
      actions: [
        {
          label: t("transferOwnership.label"),
          to: `transfer`,
          icon: <ArrowPath />,
        },
      ],
    })
  }

  if (canUpdateAddresses) {
    groups.push({
      actions: [
        {
          label: t("addresses.shippingAddress.editLabel"),
          to: "shipping-address",
          icon: <FlyingBox />,
        },
        {
          label: t("addresses.billingAddress.editLabel"),
          to: "billing-address",
          icon: <CurrencyDollar />,
        },
      ],
    })
  }

  {
    groups.push({
      actions: [
        {
          label: t("email.editLabel"),
          to: `email`,
          icon: <Envelope />,
        },
      ],
    })
  }

  return (
    <div className="flex items-center justify-between px-6 py-4">
      <Heading level="h2">{t("fields.customer")}</Heading>
      {groups.length > 0 && <ActionMenu groups={groups} />}
    </div>
  )
}
