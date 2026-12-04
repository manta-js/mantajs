import { useState } from "react";
import {
  Button,
  Container,
  Heading,
  Input,
  Label,
  Text,
  Textarea,
  Checkbox,
  createDataTableColumnHelper,
  usePrompt,
} from "@medusajs/ui";
import {
  Link,
  useParams,
  useRevalidator,
  type LoaderFunctionArgs,
  type UIMatch,
} from "react-router-dom";
import {
  AddressForm,
  AddressSummary,
  addressError,
  blankAddress,
  type AddressValues,
} from "../../../../components/address-form";
import { EditDrawer } from "../../../../components/edit-drawer";
import { ErrorState, RemoteTable } from "../../../../components/table";
import {
  api,
  date,
  personName,
  useResource,
  type Row,
} from "../../../../lib/api";

type Membership = {
  buyer_id: string;
  company_id: string;
  name: string;
  active: boolean;
};
type Buyer = Row & { b2b_companies: Membership[] };
type Address = Row &
  Partial<Omit<AddressValues, "label">> & {
    address_name?: string;
    is_default_shipping?: boolean;
    is_default_billing?: boolean;
  };
type BuyerData = { customer: Buyer };

function buyerPath(id: string) {
  return `/admin/b2b/buyers/${encodeURIComponent(id)}`;
}

export const loader = ({ params }: LoaderFunctionArgs) =>
  api<BuyerData>(buyerPath(params.id ?? ""));
export const handle = {
  breadcrumb: ({ loaderData }: UIMatch<BuyerData>) =>
    loaderData?.customer
      ? personName(loaderData.customer) || loaderData.customer.email
      : "Buyer",
};

const helper = createDataTableColumnHelper<Row>();
const orderColumns = [
  helper.accessor("display_id", {
    header: "Order",
    cell: ({ row }) => (
      <Link to={`/b2b/orders/${row.original.id}`}>
        #{row.original.display_id}
      </Link>
    ),
  }),
  helper.accessor("company", {
    header: "Company",
    cell: ({ getValue }) => getValue()?.name ?? "—",
  }),
  helper.accessor("status", { header: "Status" }),
  helper.accessor("created_at", {
    header: "Created",
    cell: ({ getValue }) => date(getValue()),
  }),
];

const contactFields = [
  { name: "first_name", label: "First name", type: "text" },
  { name: "last_name", label: "Last name", type: "text" },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "company_name", label: "Company name", type: "text" },
] as const;

const BuyerDetail = () => {
  const { id = "" } = useParams();
  const path = buyerPath(id);
  const buyer = useResource<BuyerData>(path);
  const prompt = usePrompt();
  const { revalidate } = useRevalidator();
  const [editor, setEditor] = useState<
    "contact" | "metadata" | "address" | null
  >(null);
  const [addressId, setAddressId] = useState("");
  const [address, setAddress] = useState(blankAddress());
  const [defaultShipping, setDefaultShipping] = useState(false);
  const [defaultBilling, setDefaultBilling] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [pendingRemoval, setPendingRemoval] = useState("");
  const [addressOffset, setAddressOffset] = useState(0);
  const shownAddresses = useResource<{ addresses: Address[]; count: number }>(
    `${path}/addresses?offset=${addressOffset}&limit=50&fields=${encodeURIComponent("+is_default_shipping,+is_default_billing")}`,
  );
  const customer = buyer.data?.customer;
  if (buyer.error)
    return <ErrorState message={buyer.error} retry={buyer.refresh} />;
  if (!customer) return <Text>Loading buyer…</Text>;

  const openAddress = (record?: Address) => {
    setAddressId(record?.id ?? "");
    const defaults = blankAddress();
    if (record) {
      for (const key of Object.keys(defaults) as Array<keyof AddressValues>) {
        defaults[key] =
          key === "label" ? (record.address_name ?? "") : (record[key] ?? "");
      }
    }
    setAddress(defaults);
    setDefaultShipping(record?.is_default_shipping ?? false);
    setDefaultBilling(record?.is_default_billing ?? false);
    setEditor("address");
  };

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="flex flex-col gap-y-3">
        <div className="flex items-center justify-between gap-x-3">
          <Heading>{personName(customer) || customer.email}</Heading>
          <Button
            size="small"
            variant="secondary"
            onClick={() => setEditor("contact")}
          >
            Edit buyer
          </Button>
        </div>
        <Text>{customer.email}</Text>
        {customer.phone && <Text>{customer.phone}</Text>}
      </Container>
      <Container className="flex flex-col gap-y-3">
        <Heading level="h2">Companies</Heading>
        <ul>
          {customer.b2b_companies.map((membership) => (
            <li key={membership.buyer_id}>
              <Link
                className="hover:underline"
                to={`/b2b/companies/${membership.company_id}`}
              >
                {membership.name}
              </Link>
              {!membership.active && " (Inactive)"}
            </li>
          ))}
        </ul>
      </Container>
      <Container className="flex flex-col gap-y-4">
        <div className="flex items-center justify-between gap-x-3">
          <Heading level="h2">Addresses</Heading>
          <Button
            size="small"
            variant="secondary"
            onClick={() => openAddress()}
          >
            Add address
          </Button>
        </div>
        {notice && <Text role="status">{notice}</Text>}
        {failure && (
          <Text role="alert" className="text-ui-fg-error">
            {failure}
          </Text>
        )}
        {shownAddresses.error && (
          <ErrorState
            message={shownAddresses.error}
            retry={shownAddresses.refresh}
          />
        )}
        {shownAddresses.loading && <Text>Loading addresses…</Text>}
        {!shownAddresses.loading &&
          shownAddresses.data?.addresses.length === 0 && (
            <Text>No addresses yet.</Text>
          )}
        {shownAddresses.data?.addresses.map((record) => (
          <div
            className="flex justify-between gap-3 border-ui-border-base border-t pt-3"
            key={record.id}
          >
            <div>
              {record.address_name && (
                <Text weight="plus">{record.address_name}</Text>
              )}
              <AddressSummary address={record} />
            </div>
            <div className="flex items-start gap-2">
              <Button
                size="small"
                variant="secondary"
                onClick={() => openAddress(record)}
              >
                Edit address
              </Button>
              <Button
                size="small"
                variant="secondary"
                disabled={!!pendingRemoval}
                onClick={async () => {
                  if (
                    !(await prompt({
                      title: "Remove address?",
                      description:
                        record.address_name ||
                        record.address_1 ||
                        "This address will be removed.",
                    }))
                  )
                    return;
                  setPendingRemoval(record.id);
                  setFailure("");
                  setNotice("");
                  try {
                    await api(
                      `${path}/addresses/${encodeURIComponent(record.id)}`,
                      "DELETE",
                    );
                    if (
                      addressOffset &&
                      shownAddresses.data?.addresses.length === 1
                    )
                      setAddressOffset(addressOffset - 50);
                    else shownAddresses.refresh();
                    setNotice("Address removed");
                  } catch (reason) {
                    setFailure(
                      reason instanceof Error ? reason.message : String(reason),
                    );
                  } finally {
                    setPendingRemoval("");
                  }
                }}
              >
                Remove address
              </Button>
            </div>
          </div>
        ))}
        <div className="flex gap-2">
          {addressOffset > 0 && (
            <Button
              size="small"
              variant="secondary"
              onClick={() => setAddressOffset((n) => n - 50)}
            >
              Previous addresses
            </Button>
          )}
          {(shownAddresses.data?.count ?? 0) > addressOffset + 50 && (
            <Button
              size="small"
              variant="secondary"
              onClick={() => setAddressOffset((n) => n + 50)}
            >
              Next addresses
            </Button>
          )}
        </div>
      </Container>
      <RemoteTable
        path={`/admin/b2b/orders?customer_id=${encodeURIComponent(id)}`}
        collection="orders"
        title="Orders"
        columns={orderColumns}
      />
      <Container className="flex flex-col gap-y-3">
        <div className="flex items-center justify-between gap-x-3">
          <Heading level="h2">Metadata</Heading>
          <Button
            size="small"
            variant="secondary"
            onClick={() => setEditor("metadata")}
          >
            Edit metadata
          </Button>
        </div>
        <pre className="overflow-auto text-sm">
          {JSON.stringify(customer.metadata ?? {}, null, 2)}
        </pre>
      </Container>
      {editor === "contact" && (
        <EditDrawer
          title="Edit buyer"
          onClose={() => setEditor(null)}
          onSave={async (data) => {
            const update = Object.fromEntries(
              contactFields.map(({ name }) => [
                name,
                String(data.get(name) ?? "").trim() || null,
              ]),
            );
            await api(path, "POST", update);
            buyer.refresh();
            revalidate();
          }}
        >
          {contactFields.map(({ name, label, type }) => (
            <div key={name}>
              <Label htmlFor={`buyer-${name}`}>{label}</Label>
              <Input
                id={`buyer-${name}`}
                name={name}
                type={type}
                defaultValue={customer[name] ?? ""}
                required={name === "email"}
              />
            </div>
          ))}
        </EditDrawer>
      )}
      {editor === "metadata" && (
        <EditDrawer
          title="Edit metadata"
          onClose={() => setEditor(null)}
          onSave={async (data) => {
            const metadata = JSON.parse(String(data.get("metadata") ?? "{}"));
            if (
              !metadata ||
              Array.isArray(metadata) ||
              typeof metadata !== "object"
            )
              throw Error("Enter a JSON object.");
            await api(path, "POST", { metadata });
            buyer.refresh();
          }}
        >
          <Label htmlFor="buyer-metadata">Metadata JSON</Label>
          <Textarea
            id="buyer-metadata"
            name="metadata"
            defaultValue={JSON.stringify(customer.metadata ?? {}, null, 2)}
          />
        </EditDrawer>
      )}
      {editor === "address" && (
        <EditDrawer
          title={addressId ? "Edit address" : "Add address"}
          onClose={() => setEditor(null)}
          onSave={async () => {
            const error = addressError(address);
            if (error) throw Error(error);
            const { label, ...values } = address;
            const route =
              path +
              "/addresses" +
              (addressId ? "/" + encodeURIComponent(addressId) : "");
            await api(route, "POST", {
              ...values,
              address_name: label,
              is_default_shipping: defaultShipping,
              is_default_billing: defaultBilling,
            });
            shownAddresses.refresh();
            setNotice("Address saved");
          }}
        >
          <AddressForm
            prefix="buyer-address"
            value={address}
            onChange={setAddress}
          />
          <Label className="flex items-center gap-2">
            <Checkbox
              checked={defaultShipping}
              onCheckedChange={(value) => setDefaultShipping(value === true)}
            />
            Default shipping address
          </Label>
          <Label className="flex items-center gap-2">
            <Checkbox
              checked={defaultBilling}
              onCheckedChange={(value) => setDefaultBilling(value === true)}
            />
            Default billing address
          </Label>
        </EditDrawer>
      )}
    </div>
  );
};

export default BuyerDetail;
