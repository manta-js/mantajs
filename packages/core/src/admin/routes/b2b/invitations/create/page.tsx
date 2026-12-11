import { useState } from "react";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Button, Drawer, Input, Label, Text, usePrompt } from "@medusajs/ui";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AdmissionCompanyPicker } from "../../../../components/admission-company-picker";
import { coreLabel, useCoreLocale } from "../../../../i18n/core-labels";
import { api } from "../../../../lib/api";
import { invitationErrorMessage } from "../../../../lib/invitation-error-message";
import { InvitationAvailability, InvitationReceiptView, useInvitations, type InvitationReceipt, type InvitationsContext } from "../components/invitation-ui";

export const InviteForm = ({ context: suppliedContext, onClose, initialEmail = "", initialCompany = "" }: { context?: InvitationsContext; onClose?: () => void; initialEmail?: string; initialCompany?: string } = {}) => {
  useCoreLocale();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const outletContext = useInvitations();
  const context = suppliedContext ?? outletContext;
  const prompt = usePrompt();
  const [company, setCompany] = useState(initialCompany || params.get("company_id") || "");
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [receipt, setReceipt] = useState<InvitationReceipt | null>(null);
  const close = async () => {
    if (busy) return;
    if (!receipt && email.trim() && !(await prompt({ title: coreLabel("Discard invitation?"), description: coreLabel("Your invitation has not been sent."), confirmText: coreLabel("Discard"), cancelText: coreLabel("Cancel") }))) return;
    setReceipt(null); context.clearReceipt();
    if (onClose) { onClose(); return; }
    navigate({ pathname: "/b2b/invitations", search: params.toString() });
  };
  return <Drawer open onOpenChange={open => { if (!open) void close(); }}>
    <Drawer.Content>
      <form className="flex h-full flex-col" onSubmit={async event => {
        event.preventDefault();
        if (busy || receipt || !context.issuanceReady || !company || !email.trim()) return;
        setBusy(true); setFailure("");
        try {
          const result = await api<InvitationReceipt>(`/admin/b2b/companies/${encodeURIComponent(company)}/invitations`, "POST", { email: email.trim() });
          setReceipt(result); setEmail(""); context.refresh(); context.settings.refresh();
        } catch (error) { setFailure(invitationErrorMessage(error)); context.refresh(); context.settings.refresh(); }
        finally { setBusy(false); }
      }}>
        <Drawer.Header><Drawer.Title>{coreLabel("Invite team member")}</Drawer.Title><Drawer.Description>{coreLabel("Invite someone to join a company account.")}</Drawer.Description></Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-6">
          {receipt ? <><Text size="small" role="status">{coreLabel("Invitation prepared")}</Text><InvitationReceiptView receipt={receipt} /></> : <>
            <div className="flex flex-col gap-y-2"><Label htmlFor="invite-company">{coreLabel("Company")}</Label><AdmissionCompanyPicker id="invite-company" value={company} onChange={setCompany} disabled={busy} /></div>
            <div className="flex flex-col gap-y-2"><Label htmlFor="invite-email">{coreLabel("Email")}</Label><Input id="invite-email" type="email" autoComplete="off" required maxLength={254} placeholder="name@example.com" value={email} onChange={event => setEmail(event.target.value)} disabled={busy} /></div>
            <InvitationAvailability settings={context.settings} />
          </>}
          {failure && <Text size="small" role="alert" className="text-ui-fg-error">{failure}</Text>}
        </Drawer.Body>
        <Drawer.Footer><Button size="small" type="button" variant="secondary" disabled={busy} onClick={() => { void close(); }}>{coreLabel(receipt ? "Close" : "Cancel")}</Button>{!receipt && <Button size="small" type="submit" disabled={busy || !context.issuanceReady || !company || !email.trim()} isLoading={busy}>{coreLabel("Invite")}</Button>}</Drawer.Footer>
      </form>
    </Drawer.Content>
  </Drawer>;
};
const Page = () => <PermissionGuard permissions={["b2b_company:read", "b2b_company:update"]} requireAll><InviteForm /></PermissionGuard>;
export default Page;
export const handle = { breadcrumb: () => coreLabel("Invite") };
