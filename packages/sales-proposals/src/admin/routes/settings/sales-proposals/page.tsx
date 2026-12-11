import { useEffect, useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Switch, Label, Text } from "@medusajs/ui";
import { api } from "../../../shared/lib/api";

/** Shared Core quote settings; this page owns only `merchant_initiated`. */
type QuoteSettings = { merchant_initiated: boolean; customer_initiated: boolean };
const read = (result: { quote_settings?: Partial<QuoteSettings> }): QuoteSettings => {
  const s = result.quote_settings;
  if (typeof s?.merchant_initiated !== "boolean" || typeof s?.customer_initiated !== "boolean")
    throw new Error("The saved settings are unavailable. Reload the page.");
  return { merchant_initiated: s.merchant_initiated, customer_initiated: s.customer_initiated };
};
const SalesProposalSettings = () => {
  const [persisted, setPersisted] = useState<QuoteSettings | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(""), [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true); setLoadError(""); setSaveError(""); setSaved(false);
    api("/admin/b2b/quote-settings")
      .then(result => { const value = read(result); if (current) { setPersisted(value); setEnabled(value.merchant_initiated); } })
      .catch(error => { if (current) setLoadError((error as Error).message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [revision]);
  const save = async () => {
    if (!persisted || loading || saving || loadError) return;
    setSaving(true); setSaveError(""); setSaved(false);
    try {
      // Re-read just before writing: the other initiation setting is kept as saved.
      const latest = read(await api("/admin/b2b/quote-settings"));
      const value = read(await api("/admin/b2b/quote-settings", "POST", { ...latest, merchant_initiated: enabled }));
      setPersisted(value); setEnabled(value.merchant_initiated); setSaved(true);
    } catch (error) { setSaveError((error as Error).message); }
    finally { setSaving(false); }
  };
  return <Container className="flex flex-col gap-y-4">
    <Heading level="h1">Sales proposals</Heading>
    <Text>Let your team create sales proposals for Companies.</Text>
    {loading && <Text role="status">Loading settings…</Text>}
    {loadError && <><Text role="alert">{loadError}</Text><Button variant="secondary" disabled={loading} onClick={() => setRevision(value => value + 1)}>Retry settings</Button></>}
    {!loading && !loadError && persisted && <>
      <div className="flex items-center gap-x-2">
        <Switch id="merchant_initiated" checked={enabled} disabled={saving} onCheckedChange={value => { setEnabled(value); setSaved(false); }} />
        <Label htmlFor="merchant_initiated">Merchants can create sales proposals</Label>
      </div>
      <Text>Turning this off refuses new sales proposals. Existing sales proposals and their history stay readable.</Text>
      {saveError && <Text role="alert">{saveError}</Text>}
      {saved && <Text role="status">Settings saved.</Text>}
      <Button disabled={saving || enabled === persisted.merchant_initiated} isLoading={saving} onClick={() => void save()}>Save settings</Button>
    </>}
  </Container>;
};
export default SalesProposalSettings;
export const config = defineRouteConfig({ label: "Sales proposals" });
export const handle = { breadcrumb: () => "Sales proposals" };
