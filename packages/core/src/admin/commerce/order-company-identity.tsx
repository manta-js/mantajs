import { Copy, Text } from "@medusajs/ui";
import { Link } from "react-router-dom";
import { companyOrderIdentity, type CompanyOrder } from "./order-identity";

export const OrderCompanyCell = ({ order }: { order: CompanyOrder }) => {
  const identity = companyOrderIdentity(order);
  return <div className="flex flex-col gap-y-1 py-1">
    <span>{identity.company}</span>
    <span className="text-ui-fg-subtle">{[identity.contactName, identity.email].filter(Boolean).join(" · ") || "—"}</span>
  </div>;
};
/** Replaces the native Customer ID/contact/company rows inside its existing section. */
export const OrderCompanyIdentity = ({ order }: { order: CompanyOrder }) => {
  const identity = companyOrderIdentity(order);
  const phone = order.shipping_address?.phone || order.billing_address?.phone;
  return <>
    <div className="grid grid-cols-2 items-center px-6 py-4 text-ui-fg-subtle">
      <Text size="small" leading="compact" weight="plus">Company</Text>
      {identity.companyLink ? <Link className="text-ui-fg-interactive hover:underline" to={identity.companyLink}>{identity.company}</Link> : <Text size="small">{identity.company}</Text>}
    </div>
    <div className="grid grid-cols-2 items-start px-6 py-4 text-ui-fg-subtle">
      <Text size="small" leading="compact" weight="plus">Contact</Text>
      <div className="flex flex-col gap-y-2">
        {identity.contactName && <Text size="small" leading="compact">{identity.contactName}</Text>}
        <div className="grid grid-cols-[1fr_20px] items-start gap-x-2">
          <Text size="small" leading="compact" className="text-pretty break-all">{identity.email || "—"}</Text>
          {identity.email && <Copy content={identity.email} className="text-ui-fg-muted" />}
        </div>
        {phone && <div className="grid grid-cols-[1fr_20px] items-start gap-x-2">
          <Text size="small" leading="compact" className="text-pretty break-all">{phone}</Text>
          <Copy content={phone} className="text-ui-fg-muted" />
        </div>}
      </div>
    </div>
  </>;
};
