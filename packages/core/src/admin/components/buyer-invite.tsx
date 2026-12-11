import { useState } from "react";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Button } from "@medusajs/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { InviteForm } from "../routes/b2b/invitations/create/page";
import { useResource } from "../lib/api";
import type { InvitationsContext } from "../routes/b2b/invitations/components/invitation-ui";
export function BuyerInviteAction({ customer }: { customer?: { email?: string; b2b_companies?: { company_id: string; active: boolean; available: boolean }[] } }) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  return <PermissionGuard permissions={["b2b_company:read", "b2b_company:update"]} requireAll>
    <Button size="small" variant="secondary" onClick={() => setOpen(true)}>{t("b2b.buyers.invite")}</Button>
    {open && <BuyerInviteDrawer customer={customer} close={() => setOpen(false)} />}
  </PermissionGuard>;
}
function BuyerInviteDrawer({ customer, close }: { customer?: { email?: string; b2b_companies?: { company_id: string; active: boolean; available: boolean }[] }; close: () => void }) {
  const client = useQueryClient();
  const settings = useResource("/admin/b2b/admission-settings");
  const config = settings.data?.admission_settings;
  const active = customer?.b2b_companies?.filter(link => link.active && link.available) ?? [];
  const context: InvitationsContext = {
    refresh: () => { void client.invalidateQueries(); }, revision: 0, receipt: null, clearReceipt: () => {},
    act: async () => {}, busy: false, canUpdate: true,
    issuanceReady: !settings.loading && !settings.error && !!config?.invitations_enabled && !!config?.accept_url,
    settings: { loading: settings.loading, error: settings.error, refresh: settings.refresh, config },
  };
  return <InviteForm context={context} onClose={close} initialEmail={customer?.email} initialCompany={active.length === 1 ? active[0].company_id : ""} />;
}
