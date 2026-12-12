import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Button, Drawer, Skeleton, Text } from "@medusajs/ui";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { coreLabel, useCoreLocale } from "../../../../i18n/core-labels";
import { useResource } from "../../../../lib/api";
import { InvitationAudit } from "../components/invitation-audit";
import { InvitationActions, InvitationAvailability, InvitationReceiptView, useInvitations } from "../components/invitation-ui";

export const InvitationDetail = () => {
  useCoreLocale();
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const context = useInvitations();
  const resource = useResource(`/admin/b2b/invitations/${encodeURIComponent(id!)}`, context.revision);
  const invitation = resource.data?.invitation;
  const receipt = context.receipt?.invitation.id === id ? context.receipt : null;
  const close = () => {
    if (context.busy) return;
    context.clearReceipt();
    const company = params.get("company_id"), origin = params.get("return_to");
    if (company && origin === `/b2b/companies/${encodeURIComponent(company)}`) navigate(origin);
    else { const listParams = new URLSearchParams(params); listParams.delete("return_to"); navigate({ pathname: "/b2b/invitations", search: listParams.toString() }); }
  };
  return <Drawer open onOpenChange={open => { if (!open) close(); }}>
    <Drawer.Content className="overflow-hidden">
      <Drawer.Header><div className="flex min-w-0 items-center justify-between gap-3"><Drawer.Title className="txt-compact-large-plus truncate">{coreLabel("Invitation details")}</Drawer.Title>{invitation && <InvitationActions invitation={invitation} onAction={action => { void context.act(invitation, action); }} canUpdate={context.canUpdate} busy={context.busy} issuanceReady={context.issuanceReady} />}</div><Drawer.Description>{coreLabel("Review the invitation and its activity.")}</Drawer.Description></Drawer.Header>
      <Drawer.Body className="flex min-h-0 flex-1 flex-col gap-y-6 overflow-y-auto">
        {resource.loading && <Skeleton className="h-64 w-full" />}
        {resource.error && <div className="flex flex-col gap-y-3"><Text size="small" className="text-ui-fg-error" role="alert">{resource.error}</Text><div><Button size="small" variant="secondary" onClick={resource.refresh}>{coreLabel("Retry")}</Button></div></div>}
        {receipt?.invitation_url && <InvitationReceiptView receipt={receipt} />}
        {invitation && !resource.loading && !resource.error && <InvitationAudit invitation={invitation} />}
        {context.canUpdate && invitation && ["pending", "expired"].includes(invitation.status) && <InvitationAvailability />}
      </Drawer.Body>
      <Drawer.Footer className="shrink-0"><Button size="small" variant="secondary" disabled={context.busy} onClick={close}>{coreLabel("Close")}</Button></Drawer.Footer>
    </Drawer.Content>
  </Drawer>;
};
const Page = () => <PermissionGuard permission="b2b_company:read"><InvitationDetail /></PermissionGuard>;
export default Page;
export const handle = { breadcrumb: () => coreLabel("Invitation details") };
