import { coreLabel, useCoreLocale } from "../../../../i18n/core-labels";
import { CompanyMetadataSections } from "../../../../commerce/company-metadata";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import {
  SalesAssignmentSection,
  useSalesPortfolio,
} from "../../../../lib/sales-portfolio";
import { useEffect, useState } from "react";
import {
  Link,
  Outlet,
  useNavigate,
  useLocation,
  useRevalidator,
  useParams,
  type LoaderFunctionArgs,
  type UIMatch,
} from "react-router-dom";
import {
  Button,
  Container,
  Drawer,
  Heading,
  Skeleton,
  Text,
  createDataTableColumnHelper,
  toast,
  usePrompt,
} from "@medusajs/ui";
import { CompanyGroupEditor } from "../../../../components/company-group-editor";
import { ResourcePicker } from "../../../../components/resource-picker";
import { ErrorState, RemoteTable } from "../../../../components/table";
import { api, date, Row, useResource } from "../../../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const CompanyGroupDetail = () => {
  useCoreLocale();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("b2b_company_group:update");
  const canReadCompanies = hasPermission("b2b_company:read");
  const { id } = useParams();
  const portfolio = useSalesPortfolio();
  const restricted = Boolean(portfolio.context?.restricted);
  const base = `/admin/b2b/company-groups/${id}`;
  const resource = useResource(base);
  const location = useLocation();
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const prompt = usePrompt();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const group = resource.data?.company_group as Row | undefined;
  useEffect(() => {
    if (location.state?.isSubmitSuccessful) resource.refresh();
  }, [location.key, location.state?.isSubmitSuccessful, resource.refresh]);
  async function remove(row: Row) {
    if (
      !(await prompt({
        title: coreLabel("Remove company"),
        description: coreLabel("Remove {{name}} from this company group? Existing orders keep their prices and discounts.", { name: row.name }),
        confirmText: coreLabel("Remove"),
        cancelText: coreLabel("Cancel"),
      }))
    )
      return;
    try {
      await api(`${base}/companies/${row.id}`, "DELETE");
      setRevision((value) => value + 1);
      toast.success(coreLabel("Company removed from group"));
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  const columns = [
    helper.accessor("name", {
      header: () => coreLabel("Company"),
      cell: ({ row }) => canReadCompanies ? (
        <Link
          className="font-medium hover:underline"
          to={`/b2b/companies/${row.original.id}`}
        >
          {row.original.name}
        </Link>
      ) : <span>{row.original.name}</span>,
    }),
    helper.accessor("currency_code", {
      header: () => coreLabel("Currency"),
      cell: ({ getValue }) => String(getValue()).toUpperCase(),
    }),
    helper.accessor("created_at", {
      header: () => coreLabel("Created"),
      cell: ({ getValue }) => date(getValue()),
    }),
    helper.display({
      id: "actions",
      header: "",
      cell: ({ row }) =>
        restricted || !canUpdate ? null : (
          <Button
            size="small"
            variant="transparent"
            onClick={() => remove(row.original)}
          >
            {coreLabel("Remove")}
          </Button>
        ),
    }),
  ];
  if (resource.error)
    return <ErrorState message={resource.error} retry={resource.refresh} />;
  if (!group) return <Skeleton className="h-40 w-full" />;
  return (
    <div className="flex flex-col gap-y-4">
      <Container className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Heading>{group.name}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {group.description ||
              coreLabel("Companies in this group can share commercial conditions.")}
          </Text>
          <Link
            className="text-sm text-ui-fg-interactive hover:underline"
            to="/b2b/company-groups"
          >
            {coreLabel("Back to company groups")}
          </Link>
        </div>
        {!restricted && (
          <div className="flex gap-2">
            <PermissionGuard permission="b2b_company_group:update"><Button
              size="small"
              variant="secondary"
              onClick={() => setEditing(true)}
            >
              {coreLabel("Edit")}
            </Button></PermissionGuard>
            <PermissionGuard permission="b2b_company_group:delete"><Button
              size="small"
              variant="danger"
              onClick={async () => {
                if (
                  !(await prompt({
                    title: coreLabel("Delete company group"),
                    description:
                      coreLabel("Remove this group from future price and promotion calculations? Companies and existing orders are preserved."),
                    confirmText: coreLabel("Delete"),
                    cancelText: coreLabel("Cancel"),
                  }))
                )
                  return;
                try {
                  await api(base, "DELETE");
                  toast.success(coreLabel("Company group deleted"));
                  navigate("/b2b/company-groups");
                } catch (reason) {
                  setError((reason as Error).message);
                }
              }}
            >
              {coreLabel("Delete")}
            </Button></PermissionGuard>
          </div>
        )}
      </Container>
      {error && (
        <Text role="alert" className="text-ui-fg-error" size="small">
          {error}
        </Text>
      )}
      <SalesAssignmentSection kind="company-groups" id={id || ""} />
      <RemoteTable
        path={`${base}/companies`}
        collection="companies"
        title={coreLabel("Companies")}
        columns={columns}
        refreshKey={revision}
        enableSearch={false}
        actions={
          restricted || !canUpdate || !canReadCompanies ? undefined : (
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                setSelected([]);
                setAdding(true);
              }}
            >
              {coreLabel("Add companies")}
            </Button>
          )
        }
      />
      <CompanyMetadataSections data={group} canUpdate={canUpdate && !restricted} />
      <Outlet />
      {editing && (
        <CompanyGroupEditor
          group={group}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            resource.refresh();
            void revalidator.revalidate();
          }}
        />
      )}
      {adding && (
        <Drawer
          open
          onOpenChange={(open) => {
            if (!open && !busy) setAdding(false);
          }}
        >
          <Drawer.Content>
            <Drawer.Header>
              <Drawer.Title>{coreLabel("Add companies")}</Drawer.Title>
              <Drawer.Description>{coreLabel("Select companies to add to this commercial audience.")}</Drawer.Description>
            </Drawer.Header>
            <Drawer.Body>
              {error && (
                <Text role="alert" size="small" className="text-ui-fg-error">
                  {error}
                </Text>
              )}
              <ResourcePicker
                path="/admin/b2b/companies"
                collection="companies"
                label={coreLabel("Companies")}
                selected={selected}
                onChange={setSelected}
                multiple
                disabled={busy}
              />
            </Drawer.Body>
            <Drawer.Footer>
              <Button
                size="small"
                variant="secondary"
                disabled={busy}
                onClick={() => setAdding(false)}
              >
                {coreLabel("Cancel")}
              </Button>
              <Button
                size="small"
                disabled={!selected.length}
                isLoading={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await api(`${base}/companies`, "POST", {
                      company_ids: selected.map((row) => row.id),
                    });
                    setRevision((value) => value + 1);
                    setAdding(false);
                    toast.success(coreLabel("Companies added to group"));
                  } catch (reason) {
                    setError((reason as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {coreLabel("Add selected companies")}
              </Button>
            </Drawer.Footer>
          </Drawer.Content>
        </Drawer>
      )}
    </div>
  );
};
const GuardedPage = () => <PermissionGuard permission="b2b_company_group:read"><CompanyGroupDetail /></PermissionGuard>;
export default GuardedPage;
type CompanyGroupData = { company_group: Row };

export function loader({ params }: LoaderFunctionArgs) {
  return api<CompanyGroupData>(`/admin/b2b/company-groups/${params.id}`);
}

export const handle = {
  breadcrumb: (match: UIMatch<CompanyGroupData>) =>
    match.loaderData?.company_group.name || "Company group",
  seo: () => ({ title: coreLabel("Company group") }),
};
