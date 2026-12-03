import { useState } from "react";
import { Input, Label, Text } from "@medusajs/ui";
import { useNavigate, useParams, useRevalidator } from "react-router-dom";
import { EditDrawer } from "../../../../../components/edit-drawer";
import { ResourcePicker } from "../../../../../components/resource-picker";
import { ErrorState } from "../../../../../components/table";
import { api, type Row, useResource } from "../../../../../lib/api";
import { refreshCommerceScreens } from "../../../../../commerce/screen";

const EditShippingAddress = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  const path = `/admin/b2b/draft-orders/${id}`;
  const { data, error, refresh } = useResource<{ draft_order: Row }>(path);
  const [addresses, setAddresses] = useState<Row[]>([]);

  if (error) return <ErrorState message={error} retry={refresh} />;
  if (!data) return <Text>Loading draft order…</Text>;

  const draft = data.draft_order;
  return (
    <EditDrawer
      title="Edit shipping address"
      onClose={() => navigate(`/b2b/draft-orders/${id}`)}
      onSave={async (form) => {
        const phone = String(form.get("phone") ?? "").trim();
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
        label="Company addresses"
        selected={addresses}
        onChange={setAddresses}
        display={(row) =>
          [row.label, row.address_1, row.city].filter(Boolean).join(" · ")
        }
      />
      <div>
        <Label htmlFor="draft-shipping-phone">Phone override</Label>
        <Input
          id="draft-shipping-phone"
          name="phone"
          type="tel"
          placeholder={draft.shipping_address?.phone || ""}
        />
      </div>
    </EditDrawer>
  );
};

export default EditShippingAddress;
