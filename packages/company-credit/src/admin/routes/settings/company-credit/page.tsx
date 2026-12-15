import { creditLabel, useCreditLocale } from "../../../i18n";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Alert, Button, Container, Heading, Switch, Text } from "@medusajs/ui";
import { useEffect, useState } from "react";
import { creditApi, errorMessage } from "../../../lib/client";

type Settings = { enabled: boolean };
const CreditSettings = () => {
  useCreditLocale();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true; setEnabled(null); setError("");
    creditApi<Settings>("/admin/company-credits/settings").then(data => { if (live) setEnabled(data.enabled); })
      .catch(error => { if (live) setError(errorMessage(error)); });
    return () => { live = false; };
  }, [revision]);
  async function update(next: boolean) {
    setSaving(true); setError("");
    try { setEnabled((await creditApi<Settings>("/admin/company-credits/settings", "POST", { enabled: next })).enabled); }
    catch (error) { setError(errorMessage(error)); } finally { setSaving(false); }
  }
  return <Container><Heading>{creditLabel("Company credit")}</Heading><Text className="mt-2 text-ui-fg-subtle">{creditLabel("Allow buyers to select company credit as payment for their company carts.")}</Text>
    {error && <div className="mt-4"><Alert variant="error">{error}</Alert><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>{creditLabel("Reload settings")}</Button></div>}
    <div className="my-6 flex items-center justify-between"><label htmlFor="company-credit-enabled">{creditLabel("Enable new company credit selections")}</label><Switch id="company-credit-enabled" checked={enabled ?? false} disabled={enabled === null || saving} onCheckedChange={update} /></div>
    {enabled === null && !error && <Text>{creditLabel("Loading settings…")}</Text>}
    <Text className="text-ui-fg-subtle">{creditLabel("Disabling preserves balances and movement history. Credit already selected on a cart continues through settlement; buyers can remove it. Canceling an order in full restores the company credit used to pay it.")}</Text>
  </Container>;
};
export const config = defineRouteConfig({ label: "Company credit", translationNs: "manta-company-credit" });
export default CreditSettings;
