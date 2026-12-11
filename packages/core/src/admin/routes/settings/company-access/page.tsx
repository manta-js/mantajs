import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Input, Label, Select, Skeleton, Switch, Text } from "@medusajs/ui";
import { api, useResource } from "../../../lib/api";

type Settings = { registration_mode: "review" | "immediate" | "invitation_only"; invitations_enabled: boolean; enabled: boolean; accept_url: string | null };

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
    setSaving(true); setFailure(""); setSaved(false);
    try {
      const result = await api("/admin/b2b/admission-settings", "POST", {
        registration_mode: current.registration_mode, invitations_enabled: current.invitations_enabled,
        enabled: current.enabled, accept_url: current.accept_url?.trim() || null,
      });
      setAcknowledged({ previous: persisted, current: result.admission_settings });
      setDraft(null); refresh(); setSaved(true);
    } catch (cause) { setFailure((cause as Error).message); }
    finally { setSaving(false); }
  };
  return <form className="flex flex-col gap-y-4" onSubmit={event => { event.preventDefault(); void save(); }}>
    <Container className="divide-y p-0">
      <div className="px-6 py-4"><Heading level="h1">{coreLabel("Company access")}</Heading><Text size="small" className="text-ui-fg-subtle">{coreLabel("Choose how businesses join your store and invite their team.")}</Text></div>
      {loading && <div className="px-6 py-4"><Skeleton className="h-40 w-full" /></div>}
      {error && <div className="px-6 py-4"><Text role="alert">{error}</Text><Button size="small" variant="secondary" type="button" onClick={refresh}>{coreLabel("Retry")}</Button></div>}
      {current && <>
        <div className="flex flex-col gap-y-3 px-6 py-4"><Label htmlFor="registration-mode">{coreLabel("Company registration")}</Label>
          <Select value={current.registration_mode} disabled={!canUpdate || saving} onValueChange={value => change({ registration_mode: value as Settings["registration_mode"] })}>
            <Select.Trigger id="registration-mode"><Select.Value /></Select.Trigger><Select.Content>
              <Select.Item value="review">{coreLabel("Review access requests, then grant access")}</Select.Item><Select.Item value="immediate">{coreLabel("Immediate access to a new company")}</Select.Item><Select.Item value="invitation_only">{coreLabel("Invitation only")}</Select.Item>
            </Select.Content>
          </Select><Text size="small" className="text-ui-fg-subtle">{coreLabel("Approval adds the applicant to the company. Colleagues join by accepting their own invitation.")}</Text>
        </div>
        <div className="flex items-center justify-between gap-6 px-6 py-4"><div><Label htmlFor="invitations-enabled">{coreLabel("Allow team invitations")}</Label><Text size="small" className="text-ui-fg-subtle">{coreLabel("Merchants and active company members can invite colleagues and renew links.")}</Text></div><Switch id="invitations-enabled" checked={current.invitations_enabled} disabled={!canUpdate || saving} onCheckedChange={value => change({ invitations_enabled: value })} /></div>
        <div className="flex flex-col gap-y-3 px-6 py-4"><Label htmlFor="invitation-accept-url">{coreLabel("Storefront acceptance URL")}</Label><Input id="invitation-accept-url" type="url" placeholder="https://shop.example/business/invitations/accept" value={current.accept_url ?? ""} disabled={!canUpdate || saving} onChange={event => change({ accept_url: event.target.value })} /><Text size="small" className="text-ui-fg-subtle">{coreLabel("Required to prepare or renew an invitation. Approving access requests remains available without it.")}</Text></div>
        <div className="flex items-center justify-between gap-6 px-6 py-4"><div><Label htmlFor="invitation-notifications">{coreLabel("Send invitation emails")}</Label><Text size="small" className="text-ui-fg-subtle">{coreLabel("Use your configured Medusa email provider and invitation template. Otherwise, share the private link yourself.")}</Text></div><Switch id="invitation-notifications" checked={current.enabled} disabled={!canUpdate || saving} onCheckedChange={value => change({ enabled: value })} /></div>
      </>}
      {(failure || saved) && <div className="px-6 py-4">{failure && <Text role="alert">{failure}</Text>}{saved && <Text role="status">{coreLabel("Company access settings saved.")}</Text>}</div>}
      <div className="flex justify-end px-6 py-4"><Button hidden={!canUpdate} size="small" type="submit" isLoading={saving} disabled={loading || !!error || saving || !current || !draft}>{coreLabel("Save")}</Button></div>
    </Container>
  </form>;
};

const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><CompanyAccess /></PermissionGuard>;
export default GuardedPage;
export const config = defineRouteConfig({ label: "b2b.core.company_access", translationNs: "translation", permissions: ["b2b_company:read"] });
export const handle = { breadcrumb: () => coreLabel("Company access") };
