import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, RadioGroup, Text } from "@medusajs/ui";
import { api } from "../../../lib/api";

type CommerceMode = "mixed" | "b2b_only";
const readMode = (result: { commerce?: { mode?: unknown } }): CommerceMode => {
  const mode = result.commerce?.mode;
  if (mode !== "mixed" && mode !== "b2b_only") throw new Error("The saved commerce mode is unavailable. Reload the settings.");
  return mode;
};
const CompanyCommerce = () => {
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
    } catch (error) { setSaveError((error as Error).message); }
    finally { setSaving(false); }
  };
  return <Container className="flex flex-col gap-y-4">
    <Heading level="h1">Company commerce</Heading>
    <Text>Choose the commerce available in your store. This setting is saved by Core and applies to Store API requests, including direct requests outside your storefront.</Text>
    <Link to="/b2b/invitations">Company registration and invitation settings</Link>
    {loading && <Text role="status">Loading commerce settings…</Text>}
    {loadError && <><Text role="alert">{loadError}</Text><Button variant="secondary" disabled={loading} onClick={() => setRevision(value => value + 1)}>Retry settings</Button></>}
    {!loading && !loadError && persisted && <>
      <RadioGroup aria-label="Store commerce mode" value={mode ?? persisted} disabled={saving} onValueChange={value => { if (value === "mixed" || value === "b2b_only") { setMode(value); setSaved(false); } }}>
        <RadioGroup.ChoiceBox value="mixed" label="Mixed commerce" description="Allow personal shopping and authorized company purchases." />
        <RadioGroup.ChoiceBox value="b2b_only" label="Company commerce only" description="Close native personal catalog, carts and checkout. Company purchases require an active Company and Buyer." />
      </RadioGroup>
      <Text>Customer sign-in, company applications and invitation acceptance remain available under their existing access rules. Existing Company and Buyer permissions are preserved.</Text>
      {saveError && <Text role="alert">{saveError}</Text>}
      {saved && <Text role="status">Commerce settings saved.</Text>}
      <Button disabled={saving || !mode || mode === persisted} isLoading={saving} onClick={() => void save()}>Save commerce settings</Button>
    </>}
  </Container>;
};
export default CompanyCommerce;
export const config = defineRouteConfig({ label: "Company commerce" });
export const handle = { breadcrumb: () => "Company commerce" };
