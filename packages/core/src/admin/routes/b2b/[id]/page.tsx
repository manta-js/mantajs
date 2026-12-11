import { invitationErrorMessage } from "../../../lib/invitation-error-message";
import { InvitationActorCell, InvitationRecipientCell, InvitationStatusCell, invitationStatusFilter } from "../../../components/invitation-cells";
import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { CompanyMetadataSections } from "../../../commerce/company-metadata";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { CustomerAccountCell, CustomerNameCell, CustomerFirstSeenCell } from "../../../commerce/customer-cells";
import { SalesAssignmentSection } from "../../../lib/sales-portfolio";
import { useEffect, useMemo, useState } from "react";
import {
  Link,
  Outlet,
  useNavigate,
  useLocation,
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
import { CompanyGroupsSection } from "../../../components/company-groups-section";
import { CompanyOrdersSection } from "../../../commerce/company-orders-section";
import { CurrencySelect } from "../../../components/currency-select";
import { ErrorState, RemoteTable } from "../../../components/table";
import { api, date, personName, Row, useResource } from "../../../lib/api";
const column = createDataTableColumnHelper<Row>();
type Modal = {
  kind: "company" | "billing" | "shipping" | "employees";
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
        <Text size="small" className="text-ui-fg-subtle">{coreLabel("This is the company’s only billing address. Updating it does not change addresses on existing orders.")}</Text>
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
            coreLabel("Enter a company name, a valid identifier and a three-letter currency code."),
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
        <Label htmlFor="edit-company-name">{coreLabel("Company name")}</Label>
        <Input
          id="edit-company-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={busy}
        />
      </div>
      <div className="flex flex-col gap-y-2">
        <Label htmlFor="edit-company-slug">{coreLabel("Identifier")}</Label>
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
        <Label htmlFor="edit-company-vat-number">{coreLabel("VAT number (optional)")}</Label>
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
  useCoreLocale();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("b2b_company:update");
  const canReadBuyers = hasPermission("customer:read");
  const { id } = useParams();
  const location = useLocation();
  const revalidator = useRevalidator();
  const navigate = useNavigate(),
    prompt = usePrompt();
  const base = `/admin/b2b/companies/${id}`;
  const companyResource = useResource(base),
    billingResource = useResource(base + "/billing-address");
  const company = companyResource.data?.company as Row | undefined;
  useEffect(() => {
    if (location.state?.isSubmitSuccessful) companyResource.refresh();
  }, [location.key, location.state?.isSubmitSuccessful, companyResource.refresh]);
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
      toast.success(coreLabel(message));
      if (close) setModal(null);
    } catch (reason) {
      toast.error(invitationErrorMessage((reason as Error).message));
      throw reason;
    } finally {
      setBusy(false);
    }
  };
  const remove = async (path: string, title: string, description: string) => {
    const confirmed = await prompt({
      title: coreLabel(title),
      description: coreLabel(description),
      confirmText: coreLabel("Remove"),
      cancelText: coreLabel("Cancel"),
    });
    if (confirmed) {
      try {
        await perform(() => api(path, "DELETE"), coreLabel("Removed"), false);
      } catch {}
    }
  };
  const employeeColumns = useMemo(
    () => [
      column.display({
        id: "email", header: () => coreLabel("Email"),
        cell: ({ row }) => canReadBuyers ? <Link className="hover:underline" to={`/b2b/buyers/${row.original.customer_id}`}>{row.original.customer?.email || "—"}</Link> : <span>{row.original.customer?.email || "—"}</span>,
      }),
      column.display({
        id: "name", header: () => coreLabel("Name"),
        cell: ({ row }) => <CustomerNameCell firstName={row.original.customer?.first_name} lastName={row.original.customer?.last_name} />,
      }),
      column.display({
        id: "account", header: () => coreLabel("Account"),
        cell: ({ row }) => <CustomerAccountCell hasAccount={row.original.customer?.has_account} />,
      }),
      column.accessor("invitation_status", {
        header: () => coreLabel("Invitation"),
        cell: ({ getValue }) => <InvitationStatusCell status={getValue()} />,
      }),
      column.display({
        id: "created_at", header: () => coreLabel("First seen"),
        cell: ({ row }) => <CustomerFirstSeenCell createdAt={row.original.customer?.created_at} />,
      }),
      column.display({
        id: "actions",
        cell: ({ row }) => canReadBuyers || canUpdate ? (
          <ActionMenu
            groups={[
              {
                actions: [
                  ...(canReadBuyers ? [{
                    label: coreLabel("View buyer"),
                    icon: <Users />,
                    to: `/b2b/buyers/${row.original.customer_id}`,
                  }] : []),
                  ...(canUpdate ? [{
                    label: coreLabel("Remove buyer"),
                    icon: <Trash />,
                    onClick: () =>
                      void remove(
                        base + "/buyers/" + row.original.customer_id,
                        "Remove buyer?",
                        coreLabel("This person will lose access to this company. Their personal account and other companies are preserved."),
                      ),
                  }] : []),
                ],
              },
            ]}
          />
        ) : null,
      }),
    ],
    [base, canReadBuyers, canUpdate],
  );
  const addressColumns = useMemo(
    () => [
      column.accessor("label", { header: () => coreLabel("Name") }),
      column.display({
        id: "address",
        header: () => coreLabel("Address"),
        cell: ({ row }) =>
          [row.original.address_1, row.original.postal_code, row.original.city]
            .filter(Boolean)
            .join(", "),
      }),
      column.accessor("country_code", {
        header: () => coreLabel("Country"),
        cell: ({ getValue }) => String(getValue()).toUpperCase(),
      }),
      column.display({
        id: "actions",
        cell: ({ row }) => (
          <PermissionGuard permission="b2b_company:update"><ActionMenu
            groups={[
              {
                actions: [
                  {
                    label: coreLabel("Edit address"),
                    icon: <PencilSquare />,
                    onClick: () =>
                      setModal({ kind: "shipping", address: row.original }),
                  },
                  {
                    label: coreLabel("Delete address"),
                    icon: <Trash />,
                    onClick: () =>
                      void remove(
                        base + "/addresses/" + row.original.id,
                        coreLabel("Delete shipping address?"),
                        coreLabel("Existing order addresses will be preserved."),
                      ),
                  },
                ],
              },
            ]}
          /></PermissionGuard>
        ),
      }),
    ],
    [base],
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
    employees: "Add existing customer",
  };
  const modalTitle = coreLabel(modal ? modalTitles[modal.kind] : "Company");
  return (
    <div className="flex flex-col gap-y-4">
      <SalesAssignmentSection kind="companies" id={id || ""} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-y-4">
          <Container className="divide-y p-0">
            <div className="flex items-center justify-between gap-4 px-6 py-4">
              <div>
                <Heading>{company.name}</Heading>
                <Text size="small" className="text-ui-fg-subtle">{coreLabel("B2B company")}</Text>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  color={company.status === "active" ? "green" : "orange"}
                >
                  {coreLabel(company.status === "active" ? "Active" : "Suspended")}
                </StatusBadge>
                <PermissionGuard permission="b2b_company:update"><ActionMenu
                  groups={[
                    {
                      actions: [
                        {
                          label: coreLabel("Edit company"),
                          icon: <PencilSquare />,
                          onClick: () => setModal({ kind: "company" }),
                        },
                        {
                          label: coreLabel(company.status === "active" ? "Suspend company" : "Activate company"),
                          icon: <Buildings />,
                          onClick: async () => {
                            const suspended = company.status === "active";
                            if (
                              await prompt({
                                title: coreLabel(suspended ? "Suspend company?" : "Activate company?"),
                                description: suspended
                                  ? coreLabel("Employees will not be able to purchase for this company until it is activated again.")
                                  : coreLabel("Employees will be able to purchase for this company again."),
                                confirmText: coreLabel(suspended ? "Suspend" : "Activate"),
                                cancelText: coreLabel("Cancel"),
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
                                    ? coreLabel("Company suspended")
                                    : coreLabel("Company activated"),
                                  false,
                                );
                              } catch {}
                            }
                          },
                        },
                      ],
                    },
                  ]}
                /></PermissionGuard>
              </div>
            </div>
            <SectionRow title={coreLabel("Identifier")} value={company.slug} />
            <SectionRow title={coreLabel("VAT number")} value={company.metadata?.vat_number || coreLabel("Not supplied")} />
            <SectionRow
              title={coreLabel("Currency")}
              value={String(company.currency_code).toUpperCase()}
            />
            <SectionRow title={coreLabel("Created")} value={date(company.created_at)} />
          </Container>
          <RemoteTable
            path={base + "/buyers"}
            collection="buyers"
            title={coreLabel("Buyers")}
            description={coreLabel("Customers authorized to purchase for this company.")}
            columns={employeeColumns}
            refreshKey={revision}
            actions={
              <div className="flex gap-x-2">
                <PermissionGuard permissions={["b2b_company:read", "b2b_company:update", "customer:read", "customer:create"]} requireAll><Button
                  size="small"
                  variant="secondary"
                  asChild
                >
                  <Link to={`/b2b/companies/${company.id}/buyers/create`}>{coreLabel("Create buyer")}</Link>
                </Button></PermissionGuard>
                <PermissionGuard permission="b2b_company:update"><PermissionGuard permission="customer:read"><Button
                  size="small"
                  variant="secondary"
                  onClick={() => {
                    setBuyerSelection([]);
                    setModal({ kind: "employees" });
                  }}
                >
                  {coreLabel("Add existing customer")}
                </Button></PermissionGuard></PermissionGuard>
              </div>
            }
          />
          <CompanyGroupsSection companyId={company.id} refreshKey={revision} />
          <RemoteTable
            path={base + "/invitations"}
            collection="invitations"
      emptyState={{ heading: coreLabel("No invitations yet"), description: coreLabel("Invitations sent by merchants or company members will appear here.") }}
            title={coreLabel("Team invitations")}
            description={coreLabel("People who have been invited to join this company. Invitations and active memberships are tracked separately.")}
            pageSize={20}
            enableSorting filters={invitationStatusFilter()}
            refreshKey={revision}
            columns={[
              column.accessor("email", { header: coreLabel("Email"), enableSorting: true, cell: ({ getValue }) => <InvitationRecipientCell email={getValue()} /> }),
              column.display({ id: "issuer", header: coreLabel("Created by"), cell: ({ row }) => <InvitationActorCell actor={row.original.issuer} at={row.original.created_at} /> }),
              column.accessor("token_issued_at", { header: coreLabel("Last issued"), enableSorting: true, cell: ({ row }) => <InvitationActorCell actor={row.original.last_issuer} at={row.original.token_issued_at} /> }),
              column.accessor("status", { header: coreLabel("Invitation"), cell: ({ getValue }) => <InvitationStatusCell status={getValue()} /> }),
              column.accessor("expires_at", { header: coreLabel("Expires"), enableSorting: true, cell: ({ getValue }) => date(getValue()) }),
              column.accessor("revoked_at", { header: coreLabel("Revoked by"), enableSorting: true, cell: ({ row }) => row.original.status === "revoked" ? <InvitationActorCell actor={row.original.revoker} at={row.original.revoked_at} /> : "—" }),
            ]}
            actions={<Button size="small" variant="secondary" asChild><Link to={`/b2b/invitations?company_id=${company.id}`}>{coreLabel("Manage invitations")}</Link></Button>}
          />
          <RemoteTable
            path={base + "/addresses?kind=shipping"}
            collection="addresses"
            title={coreLabel("Shipping addresses")}
            description={coreLabel("Delivery locations shared by this company’s employees.")}
            columns={addressColumns}
            refreshKey={revision}
            enableSearch={false}
            actions={
              <PermissionGuard permission="b2b_company:update"><Button
                size="small"
                variant="secondary"
                onClick={() => setModal({ kind: "shipping" })}
              >
                {coreLabel("Add address")}
              </Button></PermissionGuard>
            }
          />
          <CompanyOrdersSection companyId={company.id} />
          <CompanyMetadataSections data={company} canUpdate={canUpdate} />
        </div>
        <div className="flex min-w-0 flex-col gap-y-4">
          <Container className="divide-y p-0">
            <div className="flex items-center justify-between px-6 py-4">
              <Heading level="h2">{coreLabel("Billing address")}</Heading>
              <PermissionGuard permission="b2b_company:update"><Button
                variant="transparent"
                size="small"
                onClick={() => setModal({ kind: "billing" })}
                aria-label={coreLabel("Edit billing address")}
                disabled={billingResource.loading || !!billingResource.error}
              >
                <PencilSquare />
              </Button></PermissionGuard>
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

          </Drawer.Header>
          <Drawer.Body className="overflow-y-auto">
            {modal?.kind === "company" && (
              <CompanyEditor
                company={company}
                busy={busy}
                onSubmit={(value) =>
                  perform(
                    () => api(base, "POST", value),
                    coreLabel("Company updated"),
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
                      ? coreLabel("Billing address updated")
                      : modal.address
                        ? coreLabel("Shipping address updated")
                        : coreLabel("Shipping address added"),
                  ).then(() => {})
                }
              />
            )}

            {isPicker && (
              <ResourcePicker
                path={base + "/buyer-candidates"}
                collection="customers"
                label={coreLabel("Customer")}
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
              {coreLabel(isPicker ? "Done" : "Cancel")}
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
                      coreLabel("Buyer added"),
                    );
                  } catch {}
                }}
              >{coreLabel("Add customer")}</Button>
            )}
            {!isPicker && (
              <Button
                size="small"
                type="submit"
                form={
                  modal?.kind === "company"
                    ? "company-editor"
                    : "address-editor"
                }
                isLoading={busy}
              >
                {coreLabel("Save")}
              </Button>
            )}
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
      <Outlet />
    </div>
  );
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><CompanyDetail /></PermissionGuard>;
export default GuardedPage;

type CompanyLoaderData = { company: Row };
export async function loader({
  params,
}: LoaderFunctionArgs): Promise<CompanyLoaderData> {
  return api<CompanyLoaderData>(`/admin/b2b/companies/${params.id}`);
}
export const handle = {
  breadcrumb: (match: UIMatch<CompanyLoaderData>) => (
    <span aria-current="page">
      {match.loaderData?.company.name || coreLabel("Company")}
    </span>
  ),
  seo: (match: UIMatch<CompanyLoaderData>) => ({
    title: match.loaderData?.company.name || "Company",
  }),
};
