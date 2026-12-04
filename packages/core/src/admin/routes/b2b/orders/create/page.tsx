import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  FocusModal,
  Heading,
  Input,
  Label,
  Text,
  toast,
} from "@medusajs/ui";
import { ResourcePicker } from "../../../../components/resource-picker";
import { api, Row } from "../../../../lib/api";
type Item = { variant: Row; quantity: number };
const CreateB2BOrder = () => {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState<Row[]>([]);
  const [regions, setRegions] = useState<Row[]>([]);
  const [channels, setChannels] = useState<Row[]>([]);
  const [customers, setCustomers] = useState<Row[]>([]);
  const [addresses, setAddresses] = useState<Row[]>([]);
  const [variant, setVariant] = useState<Row[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const company = companies[0];
  const close = () => {
    if (!busy) navigate("/b2b/orders");
  };
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!company || !regions.length || !channels.length || !items.length) {
      setError(
        "Select a company, region, sales channel and at least one product variant.",
      );
      return;
    }
    if (regions[0].currency_code !== company.currency_code) {
      setError("Select a region with the company's currency.");
      return;
    }
    if (
      items.some(
        (item) =>
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 10000,
      )
    ) {
      setError("Quantities must be whole numbers between 1 and 10,000.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { order } = await api("/admin/b2b/orders", "POST", {
        company_id: company.id,
        email: email.trim(),
        ...(phone.trim() ? { shipping_phone: phone.trim() } : {}),
        region_id: regions[0].id,
        sales_channel_id: channels[0].id,
        ...(customers[0]
          ? { customer_id: customers[0].customer?.id || customers[0].id }
          : {}),
        ...(addresses[0] ? { shipping_address_id: addresses[0].id } : {}),
        items: items.map((item) => ({
          variant_id: item.variant.id,
          quantity: item.quantity,
        })),
      });
      toast.success("B2B order created");
      navigate(`/b2b/orders/${order.id}`, { replace: true });
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FocusModal
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <FocusModal.Content>
        <form
          onSubmit={submit}
          className="flex h-full flex-col overflow-hidden"
        >
          <FocusModal.Header>
            <FocusModal.Title asChild>
              <span className="sr-only">Create order</span>
            </FocusModal.Title>
            <FocusModal.Description>
              Create a native Medusa order attributed to a company.
            </FocusModal.Description>
          </FocusModal.Header>
          <FocusModal.Body className="flex flex-1 flex-col items-center overflow-y-auto px-6 py-12">
            <div className="flex w-full max-w-3xl flex-col gap-y-8">
              <div>
                <Heading>Create order</Heading>
                <Text size="small" className="text-ui-fg-subtle">
                  Company addresses and commercial conditions apply. A customer
                  contact is optional; the company does not become a customer
                  account.
                </Text>
              </div>
              {error && (
                <Text role="alert" className="text-ui-fg-error" size="small">
                  {error}
                </Text>
              )}
              <ResourcePicker
                path="/admin/b2b/companies?status=active"
                collection="companies"
                label="Companies"
                selected={companies}
                disabled={busy}
                onChange={(rows) => {
                  setCompanies(rows);
                  setCustomers([]);
                  setAddresses([]);
                  setRegions([]);
                }}
              />
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="flex flex-col gap-y-2">
                  <Label htmlFor="order-email">Order email</Label>
                  <Input
                    id="order-email"
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-y-2">
                  <Label htmlFor="order-phone">
                    Delivery phone override (optional)
                  </Label>
                  <Input
                    id="order-phone"
                    type="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                  />
                  <Text size="small">
                    Leave empty to use the selected delivery address phone.
                  </Text>
                </div>
                <ResourcePicker
                  path="/admin/regions"
                  collection="regions"
                  label="Regions"
                  selected={regions}
                  onChange={setRegions}
                  disabled={busy}
                  display={(row) =>
                    `${row.name} (${String(row.currency_code).toUpperCase()})`
                  }
                />
                <ResourcePicker
                  path="/admin/sales-channels"
                  collection="sales_channels"
                  label="Sales channels"
                  selected={channels}
                  onChange={setChannels}
                  disabled={busy}
                />
              </div>
              {company && (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <ResourcePicker
                    path={`/admin/b2b/companies/${company.id}/buyers`}
                    collection="buyers"
                    label="Employee contacts"
                    enableSearch={false}
                    selected={customers}
                    onChange={setCustomers}
                    disabled={busy}
                    display={(row) => row.customer?.email || "Customer"}
                  />
                  <ResourcePicker
                    path={`/admin/b2b/companies/${company.id}/addresses?kind=shipping`}
                    collection="addresses"
                    label="Shipping addresses"
                    enableSearch={false}
                    selected={addresses}
                    onChange={setAddresses}
                    disabled={busy}
                    display={(row) => `${row.label} · ${row.city}`}
                  />
                </div>
              )}
              <div className="flex flex-col gap-y-4">
                <Heading level="h2">Products</Heading>
                <ResourcePicker
                  path="/admin/product-variants?fields=id,title,sku,product.title"
                  collection="variants"
                  label="Product variants"
                  selected={variant}
                  onChange={setVariant}
                  disabled={busy}
                  display={(row) =>
                    [row.product?.title, row.title, row.sku]
                      .filter(Boolean)
                      .join(" · ")
                  }
                />
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  disabled={busy || !variant.length}
                  onClick={() => {
                    const selected = variant[0];
                    setItems((current) =>
                      current.some((item) => item.variant.id === selected.id)
                        ? current.map((item) =>
                            item.variant.id === selected.id
                              ? { ...item, quantity: item.quantity + 1 }
                              : item,
                          )
                        : [...current, { variant: selected, quantity: 1 }],
                    );
                    setVariant([]);
                  }}
                >
                  Add variant
                </Button>
                {items.map((item) => (
                  <div
                    key={item.variant.id}
                    className="flex flex-wrap items-end gap-3 rounded-lg border border-ui-border-base p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <Text size="small" weight="plus">
                        {[item.variant.product?.title, item.variant.title]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                      <Text size="small" className="text-ui-fg-subtle">
                        {item.variant.sku}
                      </Text>
                    </div>
                    <div className="w-24">
                      <Label htmlFor={`quantity-${item.variant.id}`}>
                        Quantity
                      </Label>
                      <Input
                        id={`quantity-${item.variant.id}`}
                        type="number"
                        min={1}
                        max={10000}
                        step={1}
                        value={item.quantity}
                        disabled={busy}
                        onChange={(event) =>
                          setItems((current) =>
                            current.map((row) =>
                              row.variant.id === item.variant.id
                                ? {
                                    ...row,
                                    quantity: Number(event.target.value),
                                  }
                                : row,
                            ),
                          )
                        }
                      />
                    </div>
                    <Button
                      type="button"
                      size="small"
                      variant="transparent"
                      disabled={busy}
                      onClick={() =>
                        setItems((current) =>
                          current.filter(
                            (row) => row.variant.id !== item.variant.id,
                          ),
                        )
                      }
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </FocusModal.Body>
          <FocusModal.Footer>
            <Button
              type="button"
              size="small"
              variant="secondary"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </Button>
            <Button type="submit" size="small" isLoading={busy}>
              Create order
            </Button>
          </FocusModal.Footer>
        </form>
      </FocusModal.Content>
    </FocusModal>
  );
};
export default CreateB2BOrder;

export const handle = {
  breadcrumb: () => "Create order",
  seo: () => ({ title: "Create order" }),
};
