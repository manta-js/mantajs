import type {} from "../../types/rbac";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { Copy, Text } from "@medusajs/ui";
import { IdentityLink } from "./identity-link";
import { useTranslation } from "react-i18next";
import { companyOrderIdentity, type CompanyOrder } from "./order-identity";

export const OrderCompanyCell = ({ order }: { order: CompanyOrder }) => {
  const identity = companyOrderIdentity(order);
  return <span className="block max-w-40 truncate" title={identity.company}>{identity.company}</span>;
};
/** Replaces the native Customer ID/contact/company rows inside its existing section. */
export const OrderCompanyIdentity = ({ order }: { order: CompanyOrder }) => {
  const identity = companyOrderIdentity(order);
  const { hasPermission } = usePermissions();
  const { t } = useTranslation();
  const canReadCompanies = hasPermission("b2b_company:read");
  const phone = identity.phone;
  return <>
    <div className="grid grid-cols-2 items-center px-6 py-4 text-ui-fg-subtle">
      <Text size="small" leading="compact" weight="plus">{t("fields.name")}</Text>
      <IdentityLink name={identity.company} to={canReadCompanies ? identity.companyLink : undefined} />
    </div>
    <PermissionGuard permission="customer:read"><div className="grid grid-cols-2 items-start px-6 py-4 text-ui-fg-subtle">
      <Text size="small" leading="compact" weight="plus">{t("b2b.orders.contact")}</Text>
      <div className="flex flex-col gap-y-2">
        {identity.contactName && <IdentityLink name={identity.contactName} to={identity.contactLink} />}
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
    {identity.transactionEmail && identity.transactionEmail !== identity.email && <div className="grid grid-cols-2 items-start px-6 py-4 text-ui-fg-subtle">
      <Text size="small" leading="compact" weight="plus">{t("b2b.orders.orderEmail")}</Text>
      <div className="grid grid-cols-[1fr_20px] items-start gap-x-2">
        <Text size="small" leading="compact" className="text-pretty break-all">{identity.transactionEmail}</Text>
        <Copy content={identity.transactionEmail} className="text-ui-fg-muted" />
      </div>
    </div>}
    </PermissionGuard>
  </>;
};
