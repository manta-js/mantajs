import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Label, Text } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
type Settings = {
  enabled: boolean;
  instructions: string;
  proof_required: boolean;
};
const BankTransferSettings = () => {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    api("/admin/bank-transfer-settings")
      .then((r) => {
        if (active.current) setSettings(r.bank_transfer_settings);
      })
      .catch((e) => {
        if (active.current) setError(e.message);
      });
    return () => {
      active.current = false;
    };
  }, []);
  return (
    <Container className="flex flex-col gap-6 p-8">
      <div>
        <Heading>Bank transfer</Heading>
        <Text>
          Configure customer instructions and the proof required before order
          confirmation.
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
            if (busy) return;
            setBusy(true);
            setError("");
            setNotice("");
            try {
              const result = await api(
                "/admin/bank-transfer-settings",
                "POST",
                settings,
              );
              if (active.current) {
                setSettings(result.bank_transfer_settings);
                setNotice("Bank transfer settings saved");
              }
            } catch (e) {
              if (active.current) setError((e as Error).message);
            } finally {
              if (active.current) setBusy(false);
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
          <Label htmlFor="bank-transfer-instructions">
            Transfer instructions and merchant bank details
            <textarea
              id="bank-transfer-instructions"
              className="w-full rounded-md border border-ui-border-base bg-ui-bg-field px-3 py-2 text-sm focus:outline focus:outline-2 focus:outline-ui-border-interactive"
              rows={6}
              maxLength={2000}
              disabled={busy}
              value={settings.instructions}
              onChange={(e) =>
                setSettings({ ...settings, instructions: e.target.value })
              }
            />
          </Label>
          <Text size="small">
            These are the receiving merchant's bank details. No customer bank
            details are requested. Submitted proof does not mean funds have been
            received.
          </Text>
          <Text size="small">
            Company-specific commercial rules are configured in Company Payment
            Options.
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
export const config = defineRouteConfig({ label: "Bank transfer settings" });
