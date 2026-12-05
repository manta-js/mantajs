import {
  Button,
  Drawer,
  Input,
  Label,
  Select,
  Skeleton,
  Text,
} from "@medusajs/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useCommerceSpace } from "./runtime";
import { useResource, type Row } from "../lib/api";

type ShippingChange = { shipping_address_id?: string; shipping_phone?: string };

/** Company addresses are selected by trusted ID, never rewritten as Customer addresses. */
export function CompanyShippingAddress() {
  const { negotiation_id, id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { sdk } = useCommerceSpace();
  const kind = location.pathname.includes("/quote-requests/")
    ? "quote-requests"
    : "sales-proposals";
  const detail = useResource(`/admin/b2b/${kind}/${negotiation_id}`);
  const companyId = detail.data?.proposition?.company_id;
  const observedPhone =
    detail.data?.proposition?.draft_order?.shipping_address?.phone;
  const currentPhone = typeof observedPhone === "string" ? observedPhone : "";
  return (
    <AddressDrawer
      key={`${companyId || "loading"}:${id}`}
      companyId={companyId}
      draftId={id!}
      currentPhone={currentPhone}
      loadError={detail.error}
      save={async (change) => {
        await sdk.client.fetch(`/admin/draft-orders/${id}`, {
          method: "POST",
          body: change,
        });
        await queryClient.invalidateQueries();
        navigate("..");
      }}
      close={() => navigate("..")}
    />
  );
}
function AddressDrawer({
  companyId,
  loadError,
  currentPhone,
  save,
  close,
}: {
  companyId?: string;
  draftId: string;
  loadError?: string;
  currentPhone: string;
  save: (change: ShippingChange) => Promise<void>;
  close: () => void;
}) {
  const result = useResource(
    companyId
      ? `/admin/b2b/companies/${encodeURIComponent(companyId)}/addresses`
      : "/admin/b2b/companies?limit=1",
  );
  const [selected, setSelected] = useState("");
  // Initialized once per Company/draft key. A resource refresh must not replace
  // the merchant's local edit or make an untouched value into an override.
  const [phone, setPhone] = useState(currentPhone);
  const [initialPhone] = useState(currentPhone);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const addresses: Row[] = result.data?.addresses || [];
  const trimmedPhone = phone.trim();
  const phoneChanged = !!trimmedPhone && trimmedPhone !== initialPhone.trim();
  const trustedAddress = addresses.some((address) => address.id === selected);
  const invalidAddress = !!selected && !trustedAddress;
  const canSave =
    !!companyId &&
    !loadError &&
    !busy &&
    !invalidAddress &&
    trimmedPhone.length <= 100 &&
    (trustedAddress || phoneChanged);
  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Drawer.Content>
        <form
          className="flex h-full flex-col"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            if (trimmedPhone.length > 100) {
              setError("Phone must be 100 characters or fewer.");
              return;
            }
            if (invalidAddress) {
              setError("Select a registered Company address.");
              return;
            }
            if (!canSave) return;
            setBusy(true);
            try {
              await save({
                ...(trustedAddress ? { shipping_address_id: selected } : {}),
                ...(phoneChanged ? { shipping_phone: trimmedPhone } : {}),
              });
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Drawer.Header>
            <Drawer.Title>Edit company shipping address</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-4">
            <Text size="small">
              Select a registered Company address. Billing remains the Company's
              billing address.
            </Text>
            {!companyId || result.loading ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <>
                <Label htmlFor="company-shipping-address">
                  Shipping address
                </Label>
                <Select
                  value={selected || "keep-current"}
                  onValueChange={(value) =>
                    setSelected(value === "keep-current" ? "" : value)
                  }
                >
                  <Select.Trigger id="company-shipping-address">
                    <Select.Value placeholder="Keep current address" />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="keep-current">
                      Keep current address
                    </Select.Item>
                    {addresses.map((a) => (
                      <Select.Item key={a.id} value={a.id}>
                        {[
                          a.label,
                          a.address_1,
                          a.postal_code,
                          a.city,
                          a.country_code,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
                {!addresses.length && (
                  <Text>
                    No Company addresses available. Add an address in Companies
                    first.
                  </Text>
                )}
              </>
            )}
            {companyId && (
              <div>
                <Label htmlFor="draft-shipping-phone">Phone override</Label>
                <Input
                  id="draft-shipping-phone"
                  name="phone"
                  type="tel"
                  maxLength={100}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  aria-describedby="draft-shipping-phone-hint"
                />
                <Text
                  id="draft-shipping-phone-hint"
                  size="small"
                  className="text-ui-fg-subtle"
                >
                  Change this field to override the delivery phone. A changed
                  address uses its registered phone unless you edit this field.
                  Leaving it blank keeps the current phone when the address is
                  unchanged.
                </Text>
              </div>
            )}
            {(error || loadError || result.error) && (
              <Text role="alert">{error || loadError || result.error}</Text>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            <Button type="button" variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSave} isLoading={busy}>
              Save
            </Button>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  );
}
