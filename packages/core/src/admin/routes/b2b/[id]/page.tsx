import { CompanyBuyerRoleCell, CompanyBuyerRoleEditor } from "../../../components/company-role-select";
import { KeyboundForm } from "@medusajs/dashboard/components";
import { useUnsavedForm } from "../../../components/unsaved-form";
import { CompanyInvitations } from "../../../components/company-invitations";
import { InvitationActorCell, InvitationRecipientCell, InvitationStatusCell, invitationStatusFilter } from "../../../components/invitation-cells";
import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { CompanyMetadataSections } from "../../../commerce/company-metadata";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { CompanyBuyerAccess } from "../../../components/company-buyer-access";
import { useBuyerPersonalAccount } from "../../../components/buyer-personal-account";
import { CustomerAccountCell, CustomerNameCell, CustomerFirstSeenCell } from "../../../commerce/customer-cells";
import { SalesAssignmentSection } from "../../../lib/sales-portfolio";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { CompanyGroupsSection } from "../../../components/company-groups-section";
import { CompanyOrdersSection } from "../../../commerce/company-orders-section";
import { CurrencySelect } from "../../../components/currency-select";
import { ErrorState, RemoteTable } from "../../../components/table";
import { api, date, personName, Row, useResource } from "../../../lib/api";
const column = createDataTableColumnHelper<Row>();
type Modal = {
  kind: "company" | "billing" | "shipping";
  address?: Row;
} | null;

function AddressEditor({
  billing,
  existing,
  companyName,
  onSubmit,
  busy,
  onDirtyChange,
}: {
  billing: boolean;
  existing?: Row;
  companyName: string;
  onSubmit: (value: AddressValues) => Promise<void>;
  busy: boolean;
  onDirtyChange: (dirty: boolean) => void;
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
  const initial = useRef(JSON.stringify(value));
  useEffect(() => { onDirtyChange(JSON.stringify(value) !== initial.current); }, [value, onDirtyChange]);
  return (
    <KeyboundForm
      id="address-editor"
      className="flex flex-col gap-y-6"
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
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
    </KeyboundForm>
  );
}
function CompanyEditor({
  company,
  onSubmit,
  busy,
  onDirtyChange,
}: {
  company: Row;
  onSubmit: (value: Record<string, unknown>) => Promise<void>;
  busy: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [name, setName] = useState(company.name as string),
    [slug, setSlug] = useState(company.slug as string),
    [currency, setCurrency] = useState(company.currency_code as string);
  const [vatNumber, setVatNumber] = useState(typeof company.metadata?.vat_number === "string" ? company.metadata.vat_number : "");
  const [vatEdited, setVatEdited] = useState(false);
  const [error, setError] = useState("");
  const initial = useRef(JSON.stringify([name, slug, currency, vatNumber]));
  useEffect(() => { onDirtyChange(JSON.stringify([name, slug, currency, vatNumber]) !== initial.current); }, [name, slug, currency, vatNumber, onDirtyChange]);
  return (
    <KeyboundForm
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
    </KeyboundForm>
  );
}
const CompanyDetail = () => {
  useCoreLocale();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("b2b_company:update");
  const canCreateDraft = (["order:read","order:create","region:read","sales_channel:read"] as const).every(permission => hasPermission(permission));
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
    if (location.state?.isSubmitSuccessful) {
      companyResource.refresh();
      billingResource.refresh();
      setRevision((value) => value + 1);
    }
  }, [location.key, location.state?.isSubmitSuccessful, companyResource.refresh, billingResource.refresh]);
  const [modal, setModal] = useState<Modal>(null),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const [editorDirty, setEditorDirty] = useState(false);
  const unsaved = useUnsavedForm(Boolean(modal) && editorDirty, busy);
  const closeEditor = async () => { if (await unsaved.confirmClose()) setModal(null); };
  useEffect(() => { setEditorDirty(false); }, [modal?.kind, modal?.address?.id]);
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
      if (close) { unsaved.markSaved(); setModal(null); }
    } catch (reason) {
      if (!close) toast.error(reason instanceof Error ? reason.message : String(reason));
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
  const personalAccount = useBuyerPersonalAccount();
  const [editingBuyerRole, setEditingBuyerRole] = useState<Row | null>(null);
  const memberColumns = useMemo(
    () => [
      column.display({
        id: "email", header: () => coreLabel("Email"),
        cell: ({ row }) => canReadBuyers ? <Link className="block max-w-48 truncate hover:underline" title={row.original.customer?.email} to={`/b2b/buyers/${row.original.customer_id}`}>{row.original.customer?.email || "—"}</Link> : <span>{row.original.customer?.email || "—"}</span>,
      }),
      column.display({
        id: "name", header: () => coreLabel("Name"),
        cell: ({ row }) => <CustomerNameCell firstName={row.original.customer?.first_name} lastName={row.original.customer?.last_name} />,
      }),
      ...(personalAccount ? [column.display({ id: "personal_account", header: () => coreLabel("Personal account"), cell: ({ row }) => <CustomerAccountCell hasAccount={row.original.customer?.has_account} /> })] : []),
      column.display({ id: "role", header: () => coreLabel("Role"), cell: ({ row }) => <CompanyBuyerRoleCell role={row.original.role} /> }),
      column.display({ id: "access", header: () => coreLabel("Access"), cell: ({ row }) => <CompanyBuyerAccess active={!!row.original.active} hasMembership={!!row.original.buyer_id} /> }),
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
                  ...(canUpdate && row.original.active && row.original.buyer_id ? [{
                    label: coreLabel("Edit role"),
                    icon: <PencilSquare />,
                    onClick: () => setEditingBuyerRole(row.original),
                  }, {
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
    [base, canReadBuyers, canUpdate, personalAccount],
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
  const modalTitles = {
    company: "Edit company",
    billing: "Edit billing address",
    shipping: modal?.address ? "Edit shipping address" : "Add shipping address",
  };
  const modalTitle = coreLabel(modal ? modalTitles[modal.kind] : "Company");
  return (
    <div className="flex flex-col gap-y-4">
      <div className="flex w-full flex-col items-start gap-x-4 gap-y-3 xl:grid xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="flex w-full min-w-0 flex-col gap-y-4">
          <Container className="divide-y p-0">
            <div className="flex items-center justify-between gap-4 px-6 py-4">
              <div>
                <Heading level="h1">{company.name}</Heading>
                <Text size="small" className="text-ui-fg-subtle">{coreLabel("B2B company")}</Text>
              </div>
              <div className="flex items-center gap-2">
                {company.status === "active" && canCreateDraft && <Button variant="secondary" size="small" asChild>
                  <Link to={`/b2b/draft-orders/create?company_id=${encodeURIComponent(company.id)}`}>{coreLabel("Create draft order")}</Link>
                </Button>}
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
                                  ? coreLabel("Members will not be able to purchase for this company until it is activated again.")
                                  : coreLabel("Members will be able to purchase for this company again."),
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
          <CompanyInvitations companyId={company.id} revision={revision} onRefresh={refresh} />
          <RemoteTable
            path={base + "/buyers"}
            collection="buyers"
            title={coreLabel("Buyers")}
            columns={memberColumns}
            refreshKey={revision}
          />
          <CompanyGroupsSection companyId={company.id} refreshKey={revision} />
          <RemoteTable
            path={base + "/addresses?kind=shipping"}
            collection="addresses"
            title={coreLabel("Shipping addresses")}
            description={coreLabel("Delivery locations shared by this company’s members.")}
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
        <div className="flex w-full min-w-0 flex-col gap-y-4">
          <Container className="divide-y p-0">
            <div className="flex items-center justify-between px-6 py-4">
              <Heading level="h2">{coreLabel("Billing address")}</Heading>
              <PermissionGuard permission="b2b_company:update"><ActionMenu groups={[{ actions: [{ label: coreLabel("Edit billing address"), icon: <PencilSquare />, onClick: () => setModal({ kind: "billing" }), disabled: billingResource.loading || !!billingResource.error }] }]} /></PermissionGuard>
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
          <SalesAssignmentSection kind="companies" id={id || ""} editable={canUpdate} />
        </div>
      </div>
      {unsaved.guard}
      {editingBuyerRole && <CompanyBuyerRoleEditor key={editingBuyerRole.customer_id} companyId={id!} customerId={editingBuyerRole.customer_id} role={editingBuyerRole.role} editable={canUpdate && !!editingBuyerRole.active && !!editingBuyerRole.buyer_id} onRefresh={refresh} onClose={() => setEditingBuyerRole(null)} />}
      <Drawer
        open={!!modal}
        onOpenChange={(open) => {
          if (!open) void closeEditor();
        }}
      >
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>{modalTitle}</Drawer.Title>
            <Drawer.Description className="sr-only">{coreLabel("Update the company details or address, then save your changes.")}</Drawer.Description>

          </Drawer.Header>
          <Drawer.Body className="overflow-y-auto">
            {modal?.kind === "company" && (
              <CompanyEditor
                company={company}
                busy={busy}
                onDirtyChange={setEditorDirty}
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
                onDirtyChange={setEditorDirty}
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
          </Drawer.Body>
          <Drawer.Footer>
            <Button
              size="small"
              variant="secondary"
              onClick={() => { void closeEditor(); }}
              disabled={busy}
            >
              {coreLabel("Cancel")}
            </Button>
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
