import { KeyboundForm } from "@medusajs/dashboard/components";
import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Input, Label, Select, Skeleton, Switch, Text } from "@medusajs/ui";
import { api, useResource } from "../../../lib/api";

type Settings = { registration_mode: "review" | "immediate" | "invitation_only"; invitations_enabled: boolean; enabled: boolean; accept_url: string | null; accept_url_source?: "env" | "database" | "unset"; accept_url_readonly?: boolean };
/** Only merchant business choices are written. The effective account page URL
 * is configured by the Medusa environment, never copied into legacy DB storage. */
export const companyAccessPayload = (current: Settings): Pick<Settings, "registration_mode" | "invitations_enabled" | "enabled"> => ({
  registration_mode: current.registration_mode, invitations_enabled: current.invitations_enabled,
  enabled: current.enabled,
});

const CompanyAccess = () => {
  useCoreLocale();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("b2b_company:update");
  const { data, loading, error, refresh } = useResource("/admin/b2b/admission-settings");
  const [draft, setDraft] = useState<Settings | null>(null);
  const [acknowledged, setAcknowledged] = useState<{ previous: Settings | undefined; current: Settings } | null>(null);
  const [saving, setSaving] = useState(false), [failure, setFailure] = useState(""), [saved, setSaved] = useState(false);
  const persisted = data?.admission_settings as Settings | undefined;
  const current = draft ?? (acknowledged && acknowledged.previous === persisted ? acknowledged.current : persisted);
  const change = (patch: Partial<Settings>) => { if (current) { setDraft({ ...current, ...patch }); setSaved(false); } };
  const save = async () => {
    if (!canUpdate || !current || saving) return;
    if (current.enabled && !current.accept_url) { setFailure(coreLabel("Connect your customer account page, or turn off invitation emails before saving.")); return; }
    setSaving(true); setFailure(""); setSaved(false);
    try {
      const result = await api("/admin/b2b/admission-settings", "POST", companyAccessPayload(current));
      setAcknowledged({ previous: persisted, current: result.admission_settings });
      setDraft(null); refresh(); setSaved(true);
    } catch (cause) { setFailure((cause as Error).message); }
    finally { setSaving(false); }
  };
  return <KeyboundForm className="flex flex-col gap-y-4" onSubmit={event => { event.preventDefault(); void save(); }}>
    <Container className="divide-y p-0">
      <div className="px-6 py-4"><Heading level="h1">{coreLabel("Company access")}</Heading><Text size="small" className="text-ui-fg-subtle">{coreLabel("Choose how companies join your store.")}</Text></div>
      {loading && <div className="px-6 py-4"><Skeleton className="h-40 w-full" /></div>}
      {error && <div className="px-6 py-4"><Text role="alert">{error}</Text><Button size="small" variant="secondary" type="button" onClick={refresh}>{coreLabel("Retry")}</Button></div>}
      {current && <>
        <div className="flex flex-col gap-y-3 px-6 py-4"><Label htmlFor="registration-mode">{coreLabel("New company accounts")}</Label>
          <Select value={current.registration_mode} disabled={!canUpdate || saving} onValueChange={value => change({ registration_mode: value as Settings["registration_mode"] })}>
            <Select.Trigger id="registration-mode"><Select.Value /></Select.Trigger><Select.Content>
              <Select.Item value="review">{coreLabel("After approval")}</Select.Item><Select.Item value="immediate">{coreLabel("Immediate access")}</Select.Item><Select.Item value="invitation_only">{coreLabel("Invitation only")}</Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div className="flex items-center justify-between gap-6 px-6 py-4"><div><Label htmlFor="invitations-enabled">{coreLabel("Allow invitations")}</Label><Text size="small" className="text-ui-fg-subtle">{coreLabel("Invite colleagues to company accounts.")}</Text></div><Switch id="invitations-enabled" checked={current.invitations_enabled} disabled={!canUpdate || saving} onCheckedChange={value => change({ invitations_enabled: value })} /></div>
        <div className="flex items-center justify-between gap-6 px-6 py-4"><div><Label htmlFor="invitation-notifications">{coreLabel("Send invitations by email")}</Label><Text size="small" className="text-ui-fg-subtle">{coreLabel("Send an email when an invitation is created or renewed.")}</Text></div><Switch id="invitation-notifications" checked={current.enabled} disabled={!canUpdate || saving} onCheckedChange={value => change({ enabled: value })} /></div>
        <div className="flex flex-col gap-y-2 px-6 py-4"><Label htmlFor="customer-account-page">{coreLabel("Customer account page")}</Label><Input id="customer-account-page" type="url" autoComplete="off" value={current.accept_url ?? ""} readOnly aria-readonly /><Text size="small" className="text-ui-fg-subtle">{coreLabel("Managed by your storefront integration.")}</Text></div>
      </>}
      {(failure || saved) && <div className="px-6 py-4">{failure && <Text role="alert">{failure}</Text>}{saved && <Text role="status">{coreLabel("Company access settings saved.")}</Text>}</div>}
      <div className="flex justify-end px-6 py-4"><Button hidden={!canUpdate} size="small" type="submit" isLoading={saving} disabled={loading || !!error || saving || !current || !draft}>{coreLabel("Save")}</Button></div>
    </Container>
  </KeyboundForm>;
};

const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><CompanyAccess /></PermissionGuard>;
export default GuardedPage;
export const config = defineRouteConfig({ label: "b2b.core.company_access", translationNs: "translation", permissions: ["b2b_company:read"] });
export const handle = { breadcrumb: () => coreLabel("Company access") };
