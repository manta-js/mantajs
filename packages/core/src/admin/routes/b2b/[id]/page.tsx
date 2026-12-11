import { SalesAssignmentSection } from "../../../lib/sales-portfolio";
import { useMemo, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useRevalidator,
  type LoaderFunctionArgs,
  type UIMatch,
} from "react-router-dom";
import { ActionMenu, SectionRow } from "@medusajs/dashboard/components";
import { PencilSquare, Trash, Users, Buildings } from "@medusajs/icons";
import {
  Button,
  Container,
  Drawer,
  Heading,
  Input,
  Label,
  Skeleton,
  StatusBadge,
  Text,
  createDataTableColumnHelper,
  toast,
  usePrompt,
} from "@medusajs/ui";
import {
  AddressForm,
  AddressSummary,
  AddressValues,
  addressError,
  blankAddress,
} from "../../../components/address-form";
import { ResourcePicker } from "../../../components/resource-picker";
import { BuyerCreateForm } from "../../../components/buyer-create-form";
import { CurrencySelect } from "../../../components/currency-select";
import { ErrorState, RemoteTable } from "../../../components/table";
import { api, date, personName, Row, useResource } from "../../../lib/api";
const column = createDataTableColumnHelper<Row>();
type Modal = {
  kind: "company" | "billing" | "shipping" | "employees" | "create-buyer";
  address?: Row;
} | null;

function AddressEditor({
  billing,
  existing,
  companyName,
  onSubmit,
  busy,
}: {
  billing: boolean;
  existing?: Row;
  companyName: string;
  onSubmit: (value: AddressValues) => Promise<void>;
  busy: boolean;
}) {
  const [value, setValue] = useState<AddressValues>(() => {
    const defaults = blankAddress(companyName, billing ? "Billing" : "");
    return Object.fromEntries(
      Object.entries(defaults).map(([key, fallback]) => [
        key,
        existing?.[key] ?? fallback,
      ]),
    ) as AddressValues;
  });
  const [error, setError] = useState("");
  return (
    <form
      id="address-editor"
      className="flex flex-col gap-y-6"
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        const message = addressError(value);
        if (message) {
          setError(message);
          return;
        }
        setError("");
        try {
          await onSubmit({
            ...value,
            label: billing ? "Billing" : value.label.trim() || "Shipping",
          });
        } catch (reason) {
          setError((reason as Error).message);
        }
      }}
    >
      {error && (
        <Text role="alert" className="text-ui-fg-error" size="small">
          {error}
        </Text>
      )}
      {billing && (
        <Text size="small" className="text-ui-fg-subtle">
          This is the company’s only billing address. Updating it does not
          change addresses on existing orders.
        </Text>
      )}
      <fieldset disabled={busy}>
        <AddressForm
          value={value}
          onChange={setValue}
          showLabel={!billing}
          prefix="edit-address"
        />
      </fieldset>
    </form>
  );
}
function CompanyEditor({
  company,
  onSubmit,
  busy,
}: {
  company: Row;
  onSubmit: (value: Record<string, unknown>) => Promise<void>;
  busy: boolean;
}) {
  const [name, setName] = useState(company.name as string),
    [slug, setSlug] = useState(company.slug as string),
    [currency, setCurrency] = useState(company.currency_code as string);
  const [vatNumber, setVatNumber] = useState(typeof company.metadata?.vat_number === "string" ? company.metadata.vat_number : "");
  const [vatEdited, setVatEdited] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      id="company-editor"
      className="flex flex-col gap-y-6"
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        if (
          !name.trim() ||
          !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug) ||
          !/^[a-z]{3}$/.test(currency)
        ) {
          setError(
            "Enter a company name, a valid identifier and a three-letter currency code.",
          );
          return;
        }
        try {
          await onSubmit({
            name: name.trim(),
            slug,
            currency_code: currency,
            // Native metadata updates merge this single key. Omitted fiscal
            // fields and unrelated integration metadata must remain untouched.
            ...(vatEdited ? { metadata: { vat_number: vatNumber.trim() || null } } : {}),
          });
        } catch (reason) {
          setError((reason as Error).message);
        }
      }}
    >
      {error && (
        <Text role="alert" className="text-ui-fg-error" size="small">
          {error}
        </Text>
      )}
      <div className="flex flex-col gap-y-2">
        <Label htmlFor="edit-company-name">Company name</Label>
        <Input
          id="edit-company-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={busy}
        />
      </div>
      <div className="flex flex-col gap-y-2">
        <Label htmlFor="edit-company-slug">Identifier</Label>
        <Input
          id="edit-company-slug"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          disabled={busy}
        />
      </div>
      <CurrencySelect
        value={currency}
        onChange={setCurrency}
        id="edit-company-currency"
        disabled={busy}
      />
      <div className="flex flex-col gap-y-2">
        <Label htmlFor="edit-company-vat-number">VAT number (optional)</Label>
        <Input
          id="edit-company-vat-number"
          value={vatNumber}
          maxLength={50}
          onChange={event => { setVatNumber(event.target.value); setVatEdited(true); }}
          disabled={busy}
        />
      </div>
    </form>
  );
}
const CompanyDetail = () => {
  const { id } = useParams();
  const revalidator = useRevalidator();
  const navigate = useNavigate(),
    prompt = usePrompt();
  const base = `/admin/b2b/companies/${id}`;
  const companyResource = useResource(base),
    billingResource = useResource(base + "/billing-address");
  const company = companyResource.data?.company as Row | undefined;
  const [buyerSelection, setBuyerSelection] = useState<Row[]>([]);
  const [modal, setModal] = useState<Modal>(null),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const refresh = () => {
    companyResource.refresh();
    billingResource.refresh();
    setRevision((value) => value + 1);
  };
  const perform = async (
    fn: () => Promise<unknown>,
    message: string,
    close = true,
  ) => {
    setBusy(true);
    try {
      await fn();
      refresh();
      toast.success(message);
      if (close) setModal(null);
    } catch (reason) {
      toast.error((reason as Error).message);
      throw reason;
    } finally {
      setBusy(false);
    }
  };
  const remove = async (path: string, title: string, description: string) => {
    const confirmed = await prompt({
      title,
      description,
      confirmText: "Remove",
      cancelText: "Cancel",
    });
    if (confirmed) {
      try {
        await perform(() => api(path, "DELETE"), "Removed", false);
      } catch {}
    }
  };
  const employeeColumns = useMemo(
    () => [
      column.display({
        id: "email", header: "Email",
        cell: ({ row }) => <Link className="hover:underline" to={`/b2b/buyers/${row.original.customer_id}`}>{row.original.customer?.email || "—"}</Link>,
      }),
      column.display({
        id: "name", header: "Name",
        cell: ({ row }) => [row.original.customer?.first_name, row.original.customer?.last_name].filter(Boolean).join(" ") || "—",
      }),
      column.display({
        id: "account", header: "Account",
        cell: ({ row }) => row.original.customer?.has_account === true
          ? <StatusBadge color="green">Registered</StatusBadge>
          : row.original.customer?.has_account === false
            ? <StatusBadge color="orange">Guest</StatusBadge> : "—",
      }),
      column.accessor("invitation_status", {
        header: "Invitation",
        cell: ({ getValue }) => getValue() ? <StatusBadge>{String(getValue())}</StatusBadge> : "—",
      }),
      column.display({
        id: "created_at", header: "First seen",
        cell: ({ row }) => date(row.original.customer?.created_at),
      }),
      column.display({
        id: "actions",
        cell: ({ row }) => (
          <ActionMenu
            groups={[
              {
                actions: [
                  {
                    label: "View customer",
                    icon: <Users />,
                    to: `/b2b/buyers/${row.original.customer_id}`,
                  },
                  {
                    label: "Remove buyer",
                    icon: <Trash />,
                    onClick: () =>
                      void remove(
                        base + "/buyers/" + row.original.customer_id,
                        "Remove buyer?",
                        "This person will lose access to this company. Their personal account and other companies are preserved.",
                      ),
                  },
                ],
              },
            ]}
          />
        ),
      }),
    ],
    [base],
  );
  const addressColumns = useMemo(
    () => [
      column.accessor("label", { header: "Name" }),
      column.display({
        id: "address",
        header: "Address",
        cell: ({ row }) =>
          [row.original.address_1, row.original.postal_code, row.original.city]
            .filter(Boolean)
            .join(", "),
      }),
      column.accessor("country_code", {
        header: "Country",
        cell: ({ getValue }) => String(getValue()).toUpperCase(),
      }),
      column.display({
        id: "actions",
        cell: ({ row }) => (
          <ActionMenu
            groups={[
              {
                actions: [
                  {
                    label: "Edit address",
                    icon: <PencilSquare />,
                    onClick: () =>
                      setModal({ kind: "shipping", address: row.original }),
                  },
                  {
                    label: "Delete address",
                    icon: <Trash />,
                    onClick: () =>
                      void remove(
                        base + "/addresses/" + row.original.id,
                        "Delete shipping address?",
                        "Existing order addresses will be preserved.",
                      ),
                  },
                ],
              },
            ]}
          />
        ),
      }),
    ],
    [base],
  );
  const orderColumns = useMemo(
    () => [
      column.display({
        id: "order",
        header: "Order",
        cell: ({ row }) => (
          <Link
            to={`/b2b/orders/${row.original.id}`}
            className="hover:underline"
          >
            #{row.original.display_id || row.original.id}
          </Link>
        ),
      }),
      column.accessor("created_at", {
        header: "Date",
        cell: ({ getValue }) => date(getValue()),
      }),
      column.accessor("status", {
        header: "Status",
        cell: ({ getValue }) => <StatusBadge>{String(getValue())}</StatusBadge>,
      }),
      column.display({
        id: "total",
        header: "Total",
        cell: ({ row }) =>
          typeof row.original.total === "number"
            ? new Intl.NumberFormat("en", {
                style: "currency",
                currency: row.original.currency_code || "eur",
              }).format(row.original.total)
            : "—",
      }),
    ],
    [],
  );
  if (companyResource.error)
    return (
      <Container>
        <ErrorState
          message={companyResource.error}
          retry={companyResource.refresh}
        />
      </Container>
    );
  if (!company)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  const isPicker = modal?.kind === "employees";
  const modalTitles = {
    company: "Edit company",
    billing: "Edit billing address",
    shipping: modal?.address ? "Edit shipping address" : "Add shipping address",
    employees: "Add existing customers",
    "create-buyer": "Create buyer",
  };
  const modalTitle = modal ? modalTitles[modal.kind] : "Company";
  return (
    <div className="flex flex-col gap-y-4">
      <SalesAssignmentSection kind="companies" id={id || ""} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-y-4">
          <Container className="divide-y p-0">
            <div className="flex items-center justify-between gap-4 px-6 py-4">
              <div>
                <Heading>{company.name}</Heading>
                <Text size="small" className="text-ui-fg-subtle">
                  B2B company
                </Text>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  color={company.status === "active" ? "green" : "orange"}
                >
                  {company.status === "active" ? "Active" : "Suspended"}
                </StatusBadge>
                <ActionMenu
                  groups={[
                    {
                      actions: [
                        {
                          label: "Edit company",
                          icon: <PencilSquare />,
                          onClick: () => setModal({ kind: "company" }),
                        },
                        {
                          label:
                            company.status === "active"
                              ? "Suspend company"
                              : "Activate company",
                          icon: <Buildings />,
                          onClick: async () => {
                            const suspended = company.status === "active";
                            if (
                              await prompt({
                                title: suspended
                                  ? "Suspend company?"
                                  : "Activate company?",
                                description: suspended
                                  ? "Employees will not be able to purchase for this company until it is activated again."
                                  : "Employees will be able to purchase for this company again.",
                                confirmText: suspended ? "Suspend" : "Activate",
                                cancelText: "Cancel",
                              })
                            ) {
                              try {
                                await perform(
                                  () =>
                                    api(base, "POST", {
                                      status: suspended
                                        ? "suspended"
                                        : "active",
                                    }),
                                  suspended
                                    ? "Company suspended"
                                    : "Company activated",
                                  false,
                                );
                              } catch {}
                            }
                          },
                        },
                      ],
                    },
                  ]}
                />
              </div>
            </div>
            <SectionRow title="Identifier" value={company.slug} />
            <SectionRow title="VAT number" value={company.metadata?.vat_number || "Not supplied"} />
            <SectionRow
              title="Currency"
              value={String(company.currency_code).toUpperCase()}
            />
            <SectionRow title="Created" value={date(company.created_at)} />
          </Container>
          <RemoteTable
            path={base + "/buyers"}
            collection="buyers"
            title="Buyers"
            description="Customers authorized to purchase for this company."
            columns={employeeColumns}
            refreshKey={revision}
            enableSearch={false}
            actions={
              <div className="flex gap-x-2">
                <Link to={`/b2b/invitations?company_id=${company.id}`} className="text-ui-fg-interactive hover:underline">Invite employee</Link>
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => setModal({ kind: "create-buyer" })}
                >
                  Create buyer
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => {
                    setBuyerSelection([]);
                    setModal({ kind: "employees" });
                  }}
                >
                  Add existing customers
                </Button>
              </div>
            }
          />
          <RemoteTable
            path={base + "/invitations"}
            collection="invitations"
            title="Team invitations"
            description="People who have been invited to join this company. Invitations and active memberships are tracked separately."
            pageSize={20}
            enableSearch={false}
            refreshKey={revision}
            columns={[
              column.accessor("email", { header: "Email" }),
              column.accessor("status", { header: "Invitation", cell: ({ getValue }) => <StatusBadge>{String(getValue())}</StatusBadge> }),
              column.accessor("created_at", { header: "Created", cell: ({ getValue }) => date(getValue()) }),
              column.accessor("expires_at", { header: "Expires", cell: ({ getValue }) => date(getValue()) }),
            ]}
            actions={<Button size="small" variant="secondary" asChild><Link to={`/b2b/invitations?company_id=${company.id}`}>Manage invitations</Link></Button>}
          />
          <RemoteTable
            path={base + "/addresses?kind=shipping"}
            collection="addresses"
            title="Shipping addresses"
            description="Delivery locations shared by this company’s employees."
            columns={addressColumns}
            refreshKey={revision}
            enableSearch={false}
            actions={
              <Button
                size="small"
                variant="secondary"
                onClick={() => setModal({ kind: "shipping" })}
              >
                Add address
              </Button>
            }
          />
          <RemoteTable
            path={base + "/orders"}
            collection="orders"
            title="Orders"
            columns={orderColumns}
            refreshKey={revision}
            enableSearch={false}
            onRowClick={(row) => navigate(`/b2b/orders/${row.id}`)}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-y-4">
          <Container className="divide-y p-0">
            <div className="flex items-center justify-between px-6 py-4">
              <Heading level="h2">Billing address</Heading>
              <Button
                variant="transparent"
                size="small"
                onClick={() => setModal({ kind: "billing" })}
                aria-label="Edit billing address"
                disabled={billingResource.loading || !!billingResource.error}
              >
                <PencilSquare />
              </Button>
            </div>
            <div className="px-6 py-4">
              {billingResource.error ? (
                <ErrorState
                  message={billingResource.error}
                  retry={billingResource.refresh}
                />
              ) : billingResource.loading ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <AddressSummary
                  address={billingResource.data?.address || null}
                />
              )}
            </div>
          </Container>
          <Container className="divide-y p-0">
            <div className="px-6 py-4">
              <Heading level="h2">Company access</Heading>
            </div>
            <div className="flex flex-col gap-y-3 px-6 py-4">
              <Text size="small" className="text-ui-fg-subtle">
                Employees use their customer account to purchase for this
                company.
              </Text>
              <Text size="small" className="text-ui-fg-subtle">
                The billing address belongs to the company. Shipping addresses
                may be shared by all its employees.
              </Text>
            </div>
          </Container>
        </div>
      </div>
      <Drawer
        open={!!modal}
        onOpenChange={(open) => {
          if (!open && !busy) setModal(null);
        }}
      >
        <Drawer.Content className={isPicker ? "sm:max-w-[720px]" : undefined}>
          <Drawer.Header>
            <Drawer.Title>{modalTitle}</Drawer.Title>
            {modal?.kind === "create-buyer" && (
              <Drawer.Description>
                Creates a buyer contact without a store account. To authorize an
                existing store account, use Add existing customers.
              </Drawer.Description>
            )}
          </Drawer.Header>
          <Drawer.Body className="overflow-y-auto">
            {modal?.kind === "company" && (
              <CompanyEditor
                company={company}
                busy={busy}
                onSubmit={(value) =>
                  perform(
                    () => api(base, "POST", value),
                    "Company updated",
                  ).then(() => {
                    revalidator.revalidate();
                  })
                }
              />
            )}
            {(modal?.kind === "billing" || modal?.kind === "shipping") && (
              <AddressEditor
                key={modal.kind + (modal.address?.id || "")}
                billing={modal.kind === "billing"}
                existing={
                  modal.kind === "billing"
                    ? billingResource.data?.address
                    : modal.address
                }
                companyName={company.name}
                busy={busy}
                onSubmit={(value) =>
                  perform(
                    () =>
                      modal.kind === "billing"
                        ? api(base + "/billing-address", "POST", value)
                        : api(
                            base +
                              "/addresses" +
                              (modal.address ? "/" + modal.address.id : ""),
                            "POST",
                            { ...value, kind: "shipping" },
                          ),
                    modal.kind === "billing"
                      ? "Billing address updated"
                      : modal.address
                        ? "Shipping address updated"
                        : "Shipping address added",
                  ).then(() => {})
                }
              />
            )}
            {modal?.kind === "create-buyer" && (
              <BuyerCreateForm
                busy={busy}
                onSubmit={(value) =>
                  perform(
                    () => api(base + "/buyers/create", "POST", value),
                    "Buyer created",
                  )
                }
              />
            )}
            {isPicker && (
              <ResourcePicker
                path={base + "/buyer-candidates"}
                collection="customers"
                label="Customer"
                selected={buyerSelection}
                onChange={setBuyerSelection}
                disabled={busy}
              />
            )}
          </Drawer.Body>
          <Drawer.Footer>
            <Button
              size="small"
              variant="secondary"
              onClick={() => setModal(null)}
              disabled={busy}
            >
              {isPicker ? "Done" : "Cancel"}
            </Button>
            {isPicker && (
              <Button
                size="small"
                isLoading={busy}
                disabled={!buyerSelection.length}
                onClick={async () => {
                  try {
                    await perform(
                      () => api(base + "/buyers", "POST", {
                        customer_id: buyerSelection[0].id,
                      }),
                      "Buyer added",
                    );
                  } catch {}
                }}
              >
                Add customer
              </Button>
            )}
            {!isPicker && (
              <Button
                size="small"
                type="submit"
                form={
                  modal?.kind === "create-buyer"
                    ? "buyer-create"
                    : modal?.kind === "company"
                    ? "company-editor"
                    : "address-editor"
                }
                isLoading={busy}
              >
                {modal?.kind === "create-buyer" ? "Create buyer" : "Save"}
              </Button>
            )}
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </div>
  );
};
export default CompanyDetail;

type CompanyLoaderData = { company: Row };
export async function loader({
  params,
}: LoaderFunctionArgs): Promise<CompanyLoaderData> {
  return api<CompanyLoaderData>(`/admin/b2b/companies/${params.id}`);
}
export const handle = {
  breadcrumb: (match: UIMatch<CompanyLoaderData>) => (
    <span aria-current="page">
      {match.loaderData?.company.name || "Company"}
    </span>
  ),
  seo: (match: UIMatch<CompanyLoaderData>) => ({
    title: match.loaderData?.company.name || "Company",
  }),
};
