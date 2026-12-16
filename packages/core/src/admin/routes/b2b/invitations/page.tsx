import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { Button, Container, Heading, Text, toast, usePrompt } from "@medusajs/ui";
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { NativeInvitationTable } from "../../../commerce/screens";
import { listOrderCompanies, type CompanyOptionPage } from "../../../commerce/order-identity";
import { InvitationActorCell, InvitationRecipientCell, InvitationStatusCell, invitationStatusLabels } from "../../../components/invitation-cells";
import { ErrorState } from "../../../components/table";
import { coreLabel } from "../../../i18n/core-labels";
import { api, useResource, date, query, type Row } from "../../../lib/api";
import { invitationErrorMessage } from "../../../lib/invitation-error-message";
import { InvitationActions, InvitationDelivery, type InvitationReceipt, type InvitationsContext } from "./components/invitation-ui";

export const Invitations = () => {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("b2b_company:update");
  const prompt = usePrompt();
  const navigate = useNavigate();
  const location = useLocation();
  const previousPath = useRef(location.pathname);
  const [params, setParams] = useSearchParams();
  const selected = params.get("company_id") || "";
  const [companyOptions, setCompanyOptions] = useState<{ value: string; label: string }[]>([]);
  const [companyDirectoryError, setCompanyDirectoryError] = useState(false);
  useEffect(() => {
    let live = true;
    void listOrderCompanies(offset => api<CompanyOptionPage>(`/admin/b2b/companies?limit=100&offset=${offset}&order=name`))
      .then(options => { if (live) setCompanyOptions(options); }).catch(() => { if (live) { setCompanyOptions([]); setCompanyDirectoryError(true); } });
    return () => { live = false; };
  }, []);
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
  const offset = Number(params.get("offset") || 0);
  const activeQuery = {
    ...(params.get("q") ? { q: params.get("q")! } : {}),
    ...(params.get("order") ? { order: params.get("order")! } : {}),
    ...(params.get("status") ? { status: params.get("status")! } : {}),
    ...(selected ? { company_id: selected } : {}),
  };
  const invitations = useResource(`/admin/b2b/invitations?${query({ ...activeQuery, limit: 20, offset: Number.isSafeInteger(offset) && offset >= 0 ? offset : 0 })}`, revision);
  // Keep the native query controls mounted while filtering, searching or paging.
  const previousResult = useRef<typeof invitations.data>(null);
  useEffect(() => { if (invitations.data) previousResult.current = invitations.data; }, [invitations.data]);
  const result = invitations.data ?? previousResult.current;
  const options = selected && !companyOptions.some(option => option.value === selected)
    ? [...companyOptions, { value: selected, label: t("b2b.orders.selectedCompany") }] : companyOptions;
  return <>
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h1">{coreLabel("Invitations")}</Heading>
        {canUpdate && <Button size="small" variant="secondary" asChild><Link to={{ pathname: "/b2b/invitations/create", search: params.toString() }}>{coreLabel("Invite")}</Link></Button>}
      </div>
      {invitations.error ? <>
        <ErrorState message={invitations.error} retry={invitations.refresh} />
        {selected && <div className="px-6 pb-4"><Button size="small" variant="secondary" onClick={() => setParams(previous => { const next = new URLSearchParams(previous); next.delete("company_id"); next.delete("offset"); return next; }, { replace: true })}>{coreLabel("Clear company filter")}</Button></div>}
      </> : <NativeInvitationTable
        rows={result?.invitations || []} count={result?.count || 0} loading={invitations.loading && !result}
        queryObject={activeQuery} navigateTo={row => `/b2b/invitations/${encodeURIComponent(row.id)}${location.search}`}
        emptyMessage={coreLabel("Invitations sent by merchants or company members will appear here.")}
        filters={[
          ...(!companyDirectoryError || selected ? [{ key: "company_id", label: coreLabel("Company"), type: "select" as const, searchable: true, multiple: false, options }] : []),
          { key: "status", label: coreLabel("Status"), type: "select", multiple: false, options: Object.entries(invitationStatusLabels).map(([value, label]) => ({ value, label: coreLabel(label) })) },
        ]}
        columns={[
          { id: "email", header: coreLabel("Email"), render: row => <InvitationRecipientCell email={row.email} /> },
          { id: "company", header: coreLabel("Company"), render: row => <Text size="small" className="block w-36 truncate" title={row.company?.name}>{row.company?.name || coreLabel("Unavailable company")}</Text> },
          { id: "status", header: coreLabel("Status"), render: row => <InvitationStatusCell status={row.status} /> },
          { id: "issuer", header: coreLabel("Sent by"), render: row => <InvitationActorCell actor={row.issuer} compact /> },
          { id: "delivery", header: coreLabel("Email delivery"), render: row => <InvitationDelivery status={row.delivery_status} cell /> },
          { id: "created_at", header: coreLabel("Created"), render: row => <Text size="small" className="whitespace-nowrap">{date(row.created_at)}</Text> },
          { id: "actions", header: "", render: row => <InvitationActions invitation={row} onDetails={() => details(row)} onAction={action => { void act(row, action); }} canUpdate={canUpdate} busy={busy} issuanceReady={!!issuanceReady} /> },
        ]}
      />}
    </Container>
    <Outlet context={context} />
  </>;
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><Invitations /></PermissionGuard>;
export default GuardedPage;
export const config = defineRouteConfig({ label: "b2b.core.invitations", translationNs: "translation", permissions: ["b2b_company:read"], rank: 6 });
export const handle = { breadcrumb: () => coreLabel("Invitations") };
