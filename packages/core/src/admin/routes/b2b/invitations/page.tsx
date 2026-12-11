import { useCallback, useEffect, useRef, useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { Button, Label, Text, createDataTableColumnHelper, toast, usePrompt } from "@medusajs/ui";
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AdmissionCompanyPicker } from "../../../components/admission-company-picker";
import { InvitationActorCell, InvitationRecipientCell, InvitationStatusCell, invitationStatusFilter } from "../../../components/invitation-cells";
import { RemoteTable } from "../../../components/table";
import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { api, useResource, date, type Row } from "../../../lib/api";
import { invitationErrorMessage } from "../../../lib/invitation-error-message";
import { InvitationActions, InvitationDelivery, type InvitationReceipt, type InvitationsContext } from "./components/invitation-ui";

const column = createDataTableColumnHelper<Row>();
export const Invitations = () => {
  useCoreLocale();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("b2b_company:update");
  const prompt = usePrompt();
  const navigate = useNavigate();
  const location = useLocation();
  const previousPath = useRef(location.pathname);
  const [params, setParams] = useSearchParams();
  const selected = params.get("company_id") || "";
  const [revision, setRevision] = useState(0);
  const [receipt, setReceipt] = useState<InvitationReceipt | null>(null);
  const clearReceipt = useCallback(() => setReceipt(null), []);
  useEffect(() => {
    const previous = previousPath.current;
    previousPath.current = location.pathname;
    if (receipt && previous !== location.pathname && previous === `/b2b/invitations/${encodeURIComponent(receipt.invitation.id)}`) clearReceipt();
  }, [location.pathname, receipt, clearReceipt]);
  const [busy, setBusy] = useState(false);
  const refresh = () => setRevision(value => value + 1);
  const settings = useResource("/admin/b2b/admission-settings");
  const config = settings.data?.admission_settings;
  const issuanceReady = !settings.loading && !settings.error && !!config?.invitations_enabled && !!config?.accept_url;
  const details = (row: Row) => navigate({ pathname: `/b2b/invitations/${encodeURIComponent(row.id)}`, search: params.toString() });
  async function act(invitation: Row, action: "retry" | "revoke") {
    if (!canUpdate || busy) return;
    if (action === "retry" && !issuanceReady) return;
    const confirmed = await prompt(action === "retry" ? {
      title: coreLabel("Renew invitation?"), description: coreLabel("The previous link will expire. A new invitation link will be prepared."), confirmText: coreLabel("Renew invitation"), cancelText: coreLabel("Cancel"),
    } : {
      title: coreLabel("Revoke invitation?"), description: coreLabel("The invitation link will no longer grant access. Existing memberships are preserved."), confirmText: coreLabel("Revoke"), cancelText: coreLabel("Cancel"),
    });
    if (!confirmed) return;
    setBusy(true); setReceipt(null);
    try {
      const result = await api<InvitationReceipt>(`/admin/b2b/invitations/${encodeURIComponent(invitation.id)}/${action}`, "POST", {});
      setReceipt(result);
      refresh(); settings.refresh(); details(invitation);
    } catch (error) { toast.error(invitationErrorMessage(error)); refresh(); settings.refresh(); }
    finally { setBusy(false); }
  }
  const context: InvitationsContext = { refresh, revision, receipt, clearReceipt, act, busy, canUpdate, issuanceReady: !!issuanceReady, settings: { loading: settings.loading, error: settings.error, refresh: settings.refresh, config } };
  return <>
    <RemoteTable title={coreLabel("Team invitations")} headingLevel="h1"
      description={coreLabel("Follow invitations sent by merchants and company members. Access starts when the invited customer accepts.")}
      path={selected ? `/admin/b2b/invitations?company_id=${encodeURIComponent(selected)}` : "/admin/b2b/invitations"}
      collection="invitations" pageSize={20} refreshKey={revision} enableSorting filters={invitationStatusFilter()}
      onRowClick={details}
      actions={canUpdate ? <Button size="small" variant="secondary" asChild><Link to={{ pathname: "/b2b/invitations/create", search: params.toString() }}>{coreLabel("Invite")}</Link></Button> : undefined}
      toolbar={<div className="w-56 max-w-full"><Label htmlFor="invitation-company-filter" className="sr-only">{coreLabel("Company")}</Label><AdmissionCompanyPicker id="invitation-company-filter" value={selected} onChange={value => {
        setParams(previous => {
          const next = new URLSearchParams(previous);
          if (value) next.set("company_id", value); else next.delete("company_id");
          let state: Record<string, unknown> = {};
          try { const saved = JSON.parse(next.get("table:invitations") || "{}"); if (saved && typeof saved === "object" && !Array.isArray(saved)) state = saved; } catch { /* use initial page */ }
          next.set("table:invitations", JSON.stringify({ ...state, pageIndex: 0 }));
          return next;
        }, { replace: true });
        setReceipt(null);
      }} /></div>}
      emptyState={{ heading: coreLabel("No invitations yet"), description: coreLabel("Invitations sent by merchants or company members will appear here.") }}
      columns={[
        column.accessor("email", { header: coreLabel("Email"), enableSorting: true, cell: ({ getValue }) => <InvitationRecipientCell email={getValue()} /> }),
        column.display({ id: "company", header: coreLabel("Company"), cell: ({ row }) => <Link className="block w-36 truncate text-ui-fg-interactive" title={row.original.company?.name} to={`/b2b/companies/${encodeURIComponent(row.original.company_id)}`}>{row.original.company?.name || coreLabel("Unavailable company")}</Link> }),
        column.accessor("status", { header: coreLabel("Status"), cell: ({ getValue }) => <InvitationStatusCell status={getValue()} /> }),
        column.display({ id: "issuer", header: coreLabel("Sent by"), cell: ({ row }) => <InvitationActorCell actor={row.original.issuer} compact /> }),
        column.display({ id: "delivery", header: coreLabel("Delivery"), cell: ({ row }) => <InvitationDelivery status={row.original.delivery_status} /> }),
        column.accessor("created_at", { header: coreLabel("Created"), enableSorting: true, cell: ({ getValue }) => <Text size="small" className="whitespace-nowrap">{date(getValue())}</Text> }),
        column.display({ id: "actions", header: () => <span className="sr-only">{coreLabel("Actions")}</span>, cell: ({ row }) => <InvitationActions invitation={row.original} onDetails={() => details(row.original)} onAction={action => { void act(row.original, action); }} canUpdate={canUpdate} busy={busy} issuanceReady={!!issuanceReady} /> }),
      ]}
    />
    <Outlet context={context} />
  </>;
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><Invitations /></PermissionGuard>;
export default GuardedPage;
export const config = defineRouteConfig({ label: "b2b.core.team_invitations", translationNs: "translation", permissions: ["b2b_company:read"], rank: 6 });
export const handle = { breadcrumb: () => coreLabel("Team invitations") };
