import { useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useState } from "react";
import { Input, Label } from "@medusajs/ui";
import { useNavigate, useParams, useRevalidator } from "react-router-dom";
import { EditDrawer } from "../../../../../components/edit-drawer";
import { ResourcePicker } from "../../../../../components/resource-picker";
import { ErrorState } from "../../../../../components/table";
import { api, type Row, useResource } from "../../../../../lib/api";
import { refreshCommerceScreens } from "../../../../../commerce/screen";

const EditShippingAddress = () => {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  const path = `/admin/b2b/draft-orders/${id}`;
  const { data, error, refresh } = useResource<{ draft_order: Row }>(path);
  const [addresses, setAddresses] = useState<Row[]>([]);
  const [phone, setPhone] = useState("");

  if (error) return <ErrorState message={error} retry={refresh} />;
  if (!data) return <div aria-busy="true" className="bg-ui-bg-subtle h-24 animate-pulse rounded-md" />;

  const draft = data.draft_order;
  if (!draft?.company?.id) return <ErrorState message={t("b2b.orders.companyUnavailable")} retry={refresh} />;
  return (
    <EditDrawer
      title={t("b2b.orders.editShippingAddress")}
      saveDisabled={!addresses.length && !phone.trim()}
      onClose={() => navigate(`/b2b/draft-orders/${id}`)}
      onSave={async (form) => {
        const phone = String(form.get("phone") ?? "").trim();
        if (!addresses.length && !phone) throw new Error(t("b2b.orders.draftAddressSelectionRequired"));
        await api(path, "POST", {
          ...(addresses[0] ? { shipping_address_id: addresses[0].id } : {}),
          ...(phone ? { shipping_phone: phone } : {}),
        });
        await refreshCommerceScreens();
        revalidate();
      }}
    >
      <ResourcePicker
        path={`/admin/b2b/companies/${draft.company.id}/addresses`}
        collection="addresses"
        label={t("b2b.orders.companyAddresses")}
        selected={addresses}
        onChange={setAddresses}
        display={(row) =>
          [row.label, row.address_1, row.city].filter(Boolean).join(" · ")
        }
      />
      <div>
        <Label htmlFor="draft-shipping-phone">{t("b2b.orders.phoneOverride")}</Label>
        <Input
          id="draft-shipping-phone"
          name="phone"
          type="tel"
          value={phone}
          onChange={event => setPhone(event.target.value)}
          placeholder={draft.shipping_address?.phone || ""}
        />
      </div>
    </EditDrawer>
  );
};

const Page = () => <PermissionGuard permission="order:update"><PermissionGuard permission="b2b_company:read"><EditShippingAddress /></PermissionGuard></PermissionGuard>;
export default Page;
export const handle = { permissions: ["order:update", "b2b_company:read"], requireAll: true };
