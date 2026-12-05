import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Label, Text } from "@medusajs/ui";
import { useEffect, useState } from "react";

type Settings = {
  enabled: boolean;
  instructions: string;
  proof_required: boolean;
  acceptance: "customer" | "merchant" | "funds";
  release: "accepted" | "funds";
};
const field =
  "w-full rounded-md border border-ui-border-base bg-ui-bg-field px-3 py-2 text-sm focus:outline focus:outline-2 focus:outline-ui-border-interactive";
async function api(method = "GET", body?: Settings) {
  const response = await fetch("/admin/b2b/bank-transfer-settings", {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.message || "Unable to load bank transfer settings");
  return result;
}
const BankTransferSettings = () => {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    api()
      .then((result) => {
        if (active) setSettings(result.bank_transfer_settings);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <Container className="flex flex-col gap-6 p-8">
      <div>
        <Heading>Bank transfer</Heading>
        <Text>
          Define when to accept bank transfer orders and allow preparation.
          Confirmed orders retain their accepted rules.
        </Text>
      </div>
      {error && (
        <Text role="alert" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {notice && <Text role="status">{notice}</Text>}
      {!settings ? (
        <div
          className="h-24 animate-pulse rounded-lg bg-ui-bg-subtle"
          aria-label="Loading settings"
        />
      ) : (
        <form
          className="flex flex-col gap-6"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            setNotice("");
            try {
              const result = await api("POST", settings);
              setSettings(result.bank_transfer_settings);
              setNotice("Bank transfer settings saved");
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Label>
            <input
              id="bank-transfer-enabled"
              type="checkbox"
              checked={settings.enabled}
              disabled={busy}
              onChange={(e) =>
                setSettings({ ...settings, enabled: e.target.checked })
              }
            />{" "}
            Enable bank transfer
          </Label>
          <Label>
            <input
              id="bank-transfer-proof-required"
              type="checkbox"
              checked={settings.proof_required}
              disabled={busy || !settings.enabled}
              onChange={(e) =>
                setSettings({ ...settings, proof_required: e.target.checked })
              }
            />{" "}
            Require proof before customer confirmation
          </Label>
          <div className="grid gap-6 md:grid-cols-2">
            <Label htmlFor="bank-transfer-acceptance">
              Order acceptance
              <select
                id="bank-transfer-acceptance"
                className={field}
                value={settings.acceptance}
                disabled={busy || !settings.enabled}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    acceptance: e.target.value as Settings["acceptance"],
                  })
                }
              >
                <option value="customer">At customer confirmation</option>
                <option value="merchant">After merchant approval</option>
                <option value="funds">After full receipt of funds</option>
              </select>
            </Label>
            <Label htmlFor="bank-transfer-release">
              Allow preparation and shipment
              <select
                id="bank-transfer-release"
                className={field}
                value={settings.release}
                disabled={busy || !settings.enabled}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    release: e.target.value as Settings["release"],
                  })
                }
              >
                <option value="accepted">After order acceptance</option>
                <option value="funds">After full receipt of funds</option>
              </select>
            </Label>
          </div>
          <Text size="small">
            Customer confirmation is a commitment: the quote becomes an order,
            which may await approval. Proof or its approval never counts as
            payment. Payment terms may impose an additional shipping hold.
          </Text>
          <Label htmlFor="bank-transfer-instructions">
            Bank details and instructions
            <textarea
              id="bank-transfer-instructions"
              className={field}
              rows={5}
              maxLength={2000}
              disabled={busy}
              value={settings.instructions || ""}
              onChange={(e) =>
                setSettings({ ...settings, instructions: e.target.value })
              }
            />
          </Label>
          <Text size="small">
            Instructions are shown to the customer before confirmation and saved
            with the order. The option must also be allowed in the catalog and
            for the company.
          </Text>
          <div>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save settings"}
            </Button>
          </div>
        </form>
      )}
    </Container>
  );
};
export default BankTransferSettings;
export const config = defineRouteConfig({
  label: "B2B bank transfer terms",
});
