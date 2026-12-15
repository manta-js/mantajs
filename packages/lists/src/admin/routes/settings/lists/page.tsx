import { label, useListsLocale } from "../../../i18n";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Alert, Container, Heading, Switch, Text, toast } from "@medusajs/ui";
import { useState } from "react";
import { api, message, Settings, useResource } from "../../../lib/client";
import { ErrorState } from "../../../components/error-state";

const toggles: { key: keyof Settings; title: string; description: string }[] = [
  { key: "enabled", title: "Enable Lists", description: "Allow customers and active company buyers to use saved lists." },
  { key: "personal_enabled", title: "Personal lists", description: "Allow each customer to manage their own lists." },
  { key: "company_enabled", title: "Company wishlists", description: "Allow active buyers to share lists within their company." },
  { key: "templates_enabled", title: "Merchant templates", description: "Allow customers to browse published templates and copy them or add them to a cart." },
];
function SettingsPage() {
  useListsLocale();
  const resource = useResource<{ settings: Settings }>("/admin/lists/settings");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const settings = resource.data?.settings;
  async function update(key: keyof Settings, value: boolean) {
    setSaving(true); setError("");
    try {
      const response = await api<{ settings: Settings }>("/admin/lists/settings", "POST", { [key]: value });
      resource.setData(response); toast.success(label("Lists settings saved"));
    } catch (error) { setError(message(error)); } finally { setSaving(false); }
  }
  return <Container className="p-0"><div className="px-6 py-4"><Heading>{label("Lists")}</Heading><Text size="small" className="text-ui-fg-subtle">{label("Choose which saved-list features are available in your storefront.")}</Text></div>
    <ErrorState error={error || resource.error} retry={resource.refresh} />
    {settings?.enabled === false && <div className="px-6 pb-4"><Alert variant="info">{label("Lists are currently unavailable to customers. The individual feature settings below are retained.")}</Alert></div>}
    {toggles.map(toggle => <div key={toggle.key} className="flex items-center justify-between gap-6 border-t px-6 py-5"><div><label className="font-medium text-ui-fg-base" htmlFor={toggle.key}>{label(toggle.title)}</label><Text size="small" className="text-ui-fg-subtle">{label(toggle.description)}</Text></div><PermissionGuard permission="store:update" fallback={<Text size="small">{settings ? settings[toggle.key] ? label("Enabled") : label("Disabled") : label("Loading…")}</Text>}><Switch id={toggle.key} checked={settings?.[toggle.key] ?? false} disabled={!settings || saving || resource.loading} onCheckedChange={value => void update(toggle.key, value)} /></PermissionGuard></div>)}
    <Text size="small" className="border-t px-6 py-4 text-ui-fg-subtle">{label("Disabling a feature preserves lists and their items. Merchant management remains available.")}</Text>
  </Container>;
}
export const config = defineRouteConfig({ label: "Lists", translationNs: "manta-lists" });
export default function ListsSettings() { return <PermissionGuard permission="store:read"><SettingsPage /></PermissionGuard>; }
