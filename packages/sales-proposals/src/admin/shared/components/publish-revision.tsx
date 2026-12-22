import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  Checkbox,
  DatePicker,
  Label,
  Prompt,
  Text,
  Textarea,
} from "@medusajs/ui";
import { Envelope } from "@medusajs/icons";
import { api, type Row } from "../lib/api";

type Props = {
  version: number;
  p: Row;
  path: string;
  onPublished: (proposal: Row) => void;
  shareDraft?: (message: string, expiresAt: string | null, notify: boolean) => Promise<Record<string, any>>;
  description?: string;
  disabled?: boolean;
  emailEnabled: boolean;
};

export function PublishRevision({
  version,
  p,
  path,
  onPublished,
  shareDraft,
  description,
  disabled,
  emailEnabled,
}: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [notify, setNotify] = useState(true);
  const [expiry, setExpiry] = useState<Date | null>(() =>
    p.expires_at ? new Date(p.expires_at) : null,
  );
  const [error, setError] = useState("");
  const [published, setPublished] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  function close() {
    if (pending.current) return;
    setOpen(false);
    if (published) onPublished(published);
  }

  async function submit() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const expiresAt = expiry?.toISOString() ?? null;
      if (expiry && expiry.getTime() <= Date.now()) {
        setError(t("b2b.negotiations.futureExpiry"));
        return;
      }
      const send = notify && emailEnabled;
      const result = shareDraft
        ? await shareDraft(message.trim(), expiresAt, send)
        : await api(path + "/publish", "POST", {
            revision: p.revision,
            expires_at: expiresAt,
            notify_email: send,
            ...(message.trim() ? { message: message.trim() } : {}),
          });
      const target = result.sales_proposal ?? p;
      if (send && result.email?.state !== "submitted") {
        setPublished(target);
        return;
      }
      setOpen(false);
      onPublished(target);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const title = shareDraft ? t("b2b.negotiations.convertToSalesProposal", "Convert to proposal") : t("b2b.negotiations.publishVersion", { version });
  return (
    <Prompt
      variant="confirmation"
      open={open}
      onOpenChange={(value) => {
        if (!value) return close();
        setNotify(true);
        setError("");
        setOpen(true);
      }}
    >
      <Prompt.Trigger asChild>
        <Button type="button" variant="secondary" size="small" disabled={disabled}>
          {title}
        </Button>
      </Prompt.Trigger>
      <Prompt.Content className="max-h-[90vh] overflow-y-auto">
        <Prompt.Header>
          <Prompt.Title>
            {published ? t("b2b.negotiations.versionPublished") : title}
          </Prompt.Title>
          <Prompt.Description>
            {published
              ? t("b2b.negotiations.emailUnconfirmed")
              : description ?? t("b2b.negotiations.publicationHint")}
          </Prompt.Description>
        </Prompt.Header>
        <div className="flex flex-col gap-y-3 px-6 pt-3 pb-4">
          {!published && (
            <>
                <div className="flex flex-col gap-y-2">
                  <Label htmlFor="publication-message">
                    {t("b2b.negotiations.messageToBuyer")}
                  </Label>
                  <Textarea
                    id="publication-message"
                    maxLength={4000}
                    value={message}
                    disabled={busy}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>
              <div className="flex flex-col gap-y-2">
                <Label htmlFor="proposal-expiry">
                  {t("b2b.negotiations.copy.expiryOptional")}
                </Label>
                <DatePicker
                  id="proposal-expiry"
                  aria-label={t("b2b.negotiations.copy.expiry")}
                  granularity="minute"
                  value={expiry}
                  onChange={setExpiry}
                  isDisabled={busy}
                />
              </div>
              {emailEnabled ? (
                <div className="flex items-center gap-x-2">
                  <Checkbox
                    id="publication-email"
                    disabled={busy}
                    checked={notify}
                    onCheckedChange={(value) => setNotify(value === true)}
                  />
                  <Label
                    htmlFor="publication-email"
                    className="flex items-center gap-x-2"
                  >
                    <Envelope />
                    {t("b2b.negotiations.notifyBuyer")}
                  </Label>
                </div>
              ) : (
                <Text size="small" className="text-ui-fg-subtle">
                  {t("b2b.negotiations.emailUnavailable")}
                </Text>
              )}
            </>
          )}
          {error && (
            <Text role="alert" size="small" className="text-ui-fg-error">
              {error}
            </Text>
          )}
        </div>
        <Prompt.Footer>
          <Prompt.Cancel disabled={busy}>
            {published
              ? t("b2b.negotiations.close")
              : t("b2b.negotiations.copy.cancel")}
          </Prompt.Cancel>
          {!published && <Button
            type="button"
            size="small"
            isLoading={busy}
            disabled={busy}
            onClick={submit}
          >
            {shareDraft ? title : t("b2b.negotiations.publish")}
          </Button>}
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  );
}
