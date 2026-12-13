import { CompanyRoleSelect, type CompanyRole } from "../../../../components/company-role-select";
import { z } from "zod";
import { KeyboundForm } from "@medusajs/dashboard/components";
import { useState } from "react";
import { Button, Drawer, Input, Label, Text, usePrompt } from "@medusajs/ui";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AdmissionCompanyPicker } from "../../../../components/admission-company-picker";
import { coreLabel, useCoreLocale } from "../../../../i18n/core-labels";
import { api } from "../../../../lib/api";
import type { BuyerOnboardingReceipt } from "../../../../lib/company-onboarding";
import { BuyerOnboardingReceiptView } from "./onboarding-receipt";
import { invitationErrorMessage } from "../../../../lib/invitation-error-message";
import { InvitationAvailability, useInvitations, type InvitationsContext } from "./invitation-ui";

export const InviteForm = ({ context: suppliedContext, onClose, initialEmail = "", initialCompany = "", fixedCompany = false }: { context?: InvitationsContext; onClose?: () => void; initialEmail?: string; initialCompany?: string; fixedCompany?: boolean } = {}) => {
  useCoreLocale();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const outletContext = useInvitations();
  const context = suppliedContext ?? outletContext;
  const prompt = usePrompt();
  const [company, setCompany] = useState(initialCompany || params.get("company_id") || "");
  const [email, setEmail] = useState(initialEmail);
  const [role, setRole] = useState<CompanyRole>("admin");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [receipt, setReceipt] = useState<BuyerOnboardingReceipt | null>(null);
  const close = async () => {
    if (busy) return;
    if (!receipt && email.trim() && !(await prompt({ title: coreLabel("Discard invitation?"), description: coreLabel("Your invitation has not been sent."), confirmText: coreLabel("Discard"), cancelText: coreLabel("Cancel") }))) return;
    setReceipt(null); context.clearReceipt();
    if (onClose) { onClose(); return; }
    navigate({ pathname: "/b2b/invitations", search: params.toString() });
  };
  return <Drawer open onOpenChange={open => { if (!open) void close(); }}>
    <Drawer.Content className="overflow-hidden">
      <KeyboundForm noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={async event => {
        event.preventDefault();
        if (busy || receipt || !company || !email.trim()) return;
        if (!z.string().trim().email().max(254).safeParse(email).success) { setFailure(coreLabel("Enter a valid email address.")); return; }
        setBusy(true); setFailure("");
        try {
          const result = await api<BuyerOnboardingReceipt>(`/admin/b2b/companies/${encodeURIComponent(company)}/buyers`, "POST", { email: email.trim(), role });
          setReceipt(result); setEmail(""); context.refresh(); context.settings.refresh();
        } catch (error) { setFailure(invitationErrorMessage(error)); context.refresh(); context.settings.refresh(); }
        finally { setBusy(false); }
      }}>
        <Drawer.Header><Drawer.Title className="txt-compact-large-plus">{coreLabel("Invite team member")}</Drawer.Title><Drawer.Description>{coreLabel("The recipient must accept the invitation before gaining Company access.")}</Drawer.Description></Drawer.Header>
        <Drawer.Body className="flex min-h-0 flex-1 flex-col gap-y-6 overflow-y-auto">
          {receipt ? <BuyerOnboardingReceiptView receipt={receipt} /> : <>
            <div className="flex flex-col gap-y-2"><Label htmlFor="invite-company">{coreLabel("Company")}</Label><AdmissionCompanyPicker id="invite-company" value={company} onChange={setCompany} disabled={busy || fixedCompany} /></div>
            <div className="flex flex-col gap-y-2"><Label htmlFor="invite-email">{coreLabel("Email")}</Label><Input id="invite-email" type="text" inputMode="email" autoComplete="email" aria-invalid={Boolean(failure)} maxLength={254} placeholder="name@example.com" value={email} onChange={event => setEmail(event.target.value)} disabled={busy} /></div>
            <CompanyRoleSelect value={role} onChange={setRole} disabled={busy} />
            <InvitationAvailability settings={context.settings} />
          </>}
          {failure && <Text size="small" role="alert" className="text-ui-fg-error">{failure}</Text>}
        </Drawer.Body>
        <Drawer.Footer className="shrink-0"><Button size="small" type="button" variant="secondary" disabled={busy} onClick={() => { void close(); }}>{coreLabel(receipt ? "Close" : "Cancel")}</Button>{!receipt && <Button size="small" type="submit" disabled={busy || !company || !email.trim() || !context.issuanceReady} isLoading={busy}>{coreLabel("Invite")}</Button>}</Drawer.Footer>
      </KeyboundForm>
    </Drawer.Content>
  </Drawer>;
};
