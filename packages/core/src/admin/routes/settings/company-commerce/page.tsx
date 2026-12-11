import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, RadioGroup, Text } from "@medusajs/ui";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../../../lib/api";

type CommerceMode = "mixed" | "b2b_only";
const readMode = (result: { commerce?: { mode?: unknown } }): CommerceMode => {
  const mode = result.commerce?.mode;
  if (mode !== "mixed" && mode !== "b2b_only") throw new Error("The saved commerce mode is unavailable. Reload the settings.");
  return mode;
};
const CompanyCommerce = () => {
  const queryClient = useQueryClient();
  const [persisted, setPersisted] = useState<CommerceMode | null>(null);
  const [mode, setMode] = useState<CommerceMode | null>(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(""), [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true); setLoadError(""); setSaveError(""); setSaved(false);
    api("/admin/b2b/settings/commerce")
      .then(result => {
        const value = readMode(result);
        if (current) { setPersisted(value); setMode(value); }
      })
      .catch(error => { if (current) setLoadError((error as Error).message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [revision]);
  const save = async () => {
    if (!mode || loading || saving || loadError) return;
    setSaving(true); setSaveError(""); setSaved(false);
    try {
      const value = readMode(await api("/admin/b2b/settings/commerce", "POST", { mode }));
      setPersisted(value); setMode(value); setSaved(true);
      // Commerce mode affects the whole Admin, including optional shells. Let
      // each consumer re-read its own queries without importing a Dashboard.
      await queryClient.invalidateQueries();
    } catch (error) { setSaveError((error as Error).message); }
    finally { setSaving(false); }
  };
  return <div className="flex flex-col gap-y-4"><Container className="divide-y p-0">
    <div className="px-6 py-4">
      <Heading level="h1">Commerce</Heading>
      <Text size="small" className="text-ui-fg-subtle">Choose who can buy from your store.</Text>
    </div>
    <div className="px-6 py-4">
    {loading && <Text role="status">Loading commerce settings…</Text>}
    {loadError && <><Text role="alert">{loadError}</Text><Button variant="secondary" disabled={loading} onClick={() => setRevision(value => value + 1)}>Retry settings</Button></>}
    {!loading && !loadError && persisted && <>
      <RadioGroup className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-label="Store commerce mode" value={mode ?? persisted} disabled={saving} onValueChange={value => { if (value === "mixed" || value === "b2b_only") { setMode(value); setSaved(false); } }}>
        <RadioGroup.ChoiceBox value="b2b_only" label="B2B only" description="Only approved company members can buy." />
        <RadioGroup.ChoiceBox value="mixed" label="B2B + B2C" description="Sell to both individuals and company members." />
      </RadioGroup>
      <Text size="small" className="mt-4 text-ui-fg-subtle">Customers can still sign in, request company access and accept team invitations in either mode.</Text>
      {saveError && <Text role="alert">{saveError}</Text>}
      {saved && <Text role="status">Commerce settings saved.</Text>}
    </>}
    </div>
    <div className="flex justify-end px-6 py-4"><Button size="small" disabled={loading || !!loadError || saving || !mode || mode === persisted} isLoading={saving} onClick={() => void save()}>Save</Button></div>
  </Container><Container className="divide-y p-0"><div className="px-6 py-4"><Heading level="h2">Company access</Heading><Text size="small" className="text-ui-fg-subtle">Manage company registration and invitations to join a team.</Text></div><div className="px-6 py-4"><Button size="small" variant="secondary" asChild><Link to="/settings/company-access">Manage company access</Link></Button></div></Container></div>;
};
export default CompanyCommerce;
export const config = defineRouteConfig({ label: "Commerce", permissions: ["store:read"] });
export const handle = { breadcrumb: () => "Commerce" };
