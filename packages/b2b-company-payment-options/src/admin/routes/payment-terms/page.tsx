import PaymentCatalog from "../../components/payment-catalog";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Container, Heading, Text, Button, Input, Label } from "@medusajs/ui";
import { useEffect, useState } from "react";
type Part = {
  code: string;
  mode: "share" | "amount";
  value: string;
  provider_id: string;
  event: "confirmation" | "invoice" | "shipment" | "fixed";
  days: string;
  date: string;
};
const row = (i: number): Part => ({
  code: `part_${i}`,
  mode: "share",
  value: "1",
  provider_id: "",
  event: i === 1 ? "confirmation" : "invoice",
  days: i === 1 ? "0" : "30",
  date: "",
});
const field =
  "w-full rounded-md border border-ui-border-base bg-ui-bg-field px-3 py-2 text-sm focus:outline focus:outline-2 focus:outline-ui-border-interactive";
async function api(path: string, method = "GET", body?: unknown) {
  const sdk = (window as any).__sdk;
  if (sdk?.client?.fetch)
    return sdk.client.fetch(path, { method, ...(body ? { body } : {}) });
  const r = await fetch(path, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.message ?? "Request failed");
  return data;
}
const PaymentTerms = () => {
  const [templates, setTemplates] = useState<any[]>([]),
    [code, setCode] = useState(""),
    [label, setLabel] = useState(""),
    [confirmation, setConfirmation] = useState("authorization"),
    [release, setRelease] = useState("paid"),
    [parts, setParts] = useState<Part[]>([row(1)]),
    [currencies, setCurrencies] = useState(""),
    [minimum, setMinimum] = useState(""),
    [maximum, setMaximum] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const reload = async () => {
    const data = await api("/admin/b2b/payment-term-templates");
    setTemplates(data.templates);
  };
  useEffect(() => {
    reload()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  const change = (i: number, patch: Partial<Part>) =>
    setParts(parts.map((p, k) => (i === k ? { ...p, ...patch } : p)));
  const load = (t: any) => {
    setCode(t.code);
    setLabel(t.label);
    setConfirmation(t.terms.confirmation);
    setRelease(t.terms.release);
    setCurrencies((t.terms.currency_codes ?? []).join(", "));
    setMinimum(String(t.terms.min_total ?? ""));
    setMaximum(String(t.terms.max_total ?? ""));
    setParts(
      t.terms.installments.map((p: any) => ({
        code: p.code,
        mode: p.amount !== undefined ? "amount" : "share",
        value: String(p.amount ?? p.share),
        provider_id: p.provider_id ?? "",
        event: p.due.event,
        days: String(p.due.days ?? 0),
        date: p.due.date?.slice(0, 16) ?? "",
      })),
    );
    setNotice(`Editing ${t.code} : saving will create a new version.`);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/admin/b2b/payment-term-templates", "POST", {
        code,
        label,
        terms: {
          confirmation,
          release,
          installments: parts.map((p) => ({
            code: p.code,
            ...(p.mode === "amount"
              ? { amount: p.value }
              : { share: Number(p.value) }),
            ...(p.provider_id ? { provider_id: p.provider_id } : {}),
            due: {
              event: p.event,
              days: Number(p.days),
              ...(p.event === "fixed"
                ? { date: new Date(p.date + "Z").toISOString() }
                : {}),
            },
          })),
          ...(currencies
            ? {
                currency_codes: currencies
                  .split(",")
                  .map((c) => c.trim().toLowerCase()),
              }
            : {}),
          ...(minimum ? { min_total: minimum } : {}),
          ...(maximum ? { max_total: maximum } : {}),
        },
      });
      await reload();
      setNotice(
        "New version saved. Existing agreements and orders retain their terms.",
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Container className="flex flex-col gap-8 p-8">
      <div>
        <Heading>Payment terms</Heading>
        <Text>
          Create templates, then grant a version to each company through its
          payment options.
        </Text>
      </div>
      {error && (
        <p role="alert" className="text-ui-fg-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <PaymentCatalog api={api} templates={templates} />
      <form onSubmit={save} className="flex flex-col gap-8">
        <div className="grid gap-4 md:grid-cols-2">
          <Label>
            Template code
            <Input
              required
              pattern="[a-z][a-z0-9_]{0,49}"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="acompte_30_solde"
            />
          </Label>
          <Label>
            Merchant name
            <Input
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="30% deposit, balance at shipment"
            />
          </Label>
          <Label>
            Confirmation
            <select
              className={field}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            >
              <option value="authorization">
                Initial payment authorization required
              </option>
              <option value="commitment">
                Commitment accepted before payment
              </option>
            </select>
          </Label>
          <Label>
            Preparation and shipment
            <select
              className={field}
              value={release}
              onChange={(e) => setRelease(e.target.value)}
            >
              <option value="paid">After full payment</option>
              <option value="commitment">At commitment</option>
            </select>
          </Label>
        </div>
        <div className="flex flex-col gap-4">
          <Heading level="h2">Installments</Heading>
          <Text>
            Shares divide the balance after fixed amounts. For example, 1, 1, 1
            creates three equal shares. The last share receives any rounding
            remainder.
          </Text>
          {parts.map((p, i) => (
            <fieldset
              key={i}
              className="grid gap-4 rounded-lg border border-ui-border-base p-4 md:grid-cols-3"
            >
              <legend>Installment {i + 1}</legend>
              <Label>
                Code
                <Input
                  required
                  value={p.code}
                  onChange={(e) => change(i, { code: e.target.value })}
                />
              </Label>
              <Label>
                Allocation
                <select
                  className={field}
                  value={p.mode}
                  onChange={(e) => change(i, { mode: e.target.value as any })}
                >
                  <option value="share">Shares of balance</option>
                  <option value="amount">Fixed amount</option>
                </select>
              </Label>
              <Label>
                {p.mode === "share"
                  ? "Number of shares"
                  : "Amount in order currency"}
                <Input
                  required
                  type="number"
                  min={p.mode === "share" ? "1" : "0.001"}
                  step={p.mode === "share" ? "1" : "any"}
                  value={p.value}
                  onChange={(e) => change(i, { value: e.target.value })}
                />
              </Label>
              <Label>
                Reference event
                <select
                  className={field}
                  value={p.event}
                  onChange={(e) => change(i, { event: e.target.value as any })}
                >
                  <option value="confirmation">Confirmation</option>
                  <option value="invoice">Invoice</option>
                  <option value="shipment">Shipment</option>
                  <option value="fixed">Fixed date</option>
                </select>
              </Label>
              <Label>
                Delay in days
                <Input
                  type="number"
                  min="0"
                  max="36500"
                  step="1"
                  required
                  value={p.days}
                  onChange={(e) => change(i, { days: e.target.value })}
                />
              </Label>
              {p.event === "fixed" && (
                <Label>
                  UTC date
                  <Input
                    type="datetime-local"
                    required
                    value={p.date}
                    onChange={(e) => change(i, { date: e.target.value })}
                  />
                </Label>
              )}
              <Label>
                Specific provider (optional)
                <Input
                  value={p.provider_id}
                  onChange={(e) => change(i, { provider_id: e.target.value })}
                  placeholder="Default option provider"
                />
              </Label>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={parts.length === 1 || busy}
                  onClick={() => setParts(parts.filter((_, k) => k !== i))}
                >
                  Remove installment
                </Button>
              </div>
            </fieldset>
          ))}
          <div>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || parts.length >= 120}
              onClick={() => setParts([...parts, row(parts.length + 1)])}
            >
              Add installment
            </Button>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Label>
            Allowed currencies (optional)
            <Input
              value={currencies}
              onChange={(e) => setCurrencies(e.target.value)}
              placeholder="eur, jpy, bhd"
            />
          </Label>
          <Label>
            Minimum total (optional)
            <Input
              type="number"
              min="0"
              step="any"
              value={minimum}
              onChange={(e) => setMinimum(e.target.value)}
            />
          </Label>
          <Label>
            Maximum total (optional)
            <Input
              type="number"
              min="0"
              step="any"
              value={maximum}
              onChange={(e) => setMaximum(e.target.value)}
            />
          </Label>
        </div>
        <div>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save new version"}
          </Button>
        </div>
      </form>
      <section className="flex flex-col gap-4">
        <Heading level="h2">Available versions</Heading>
        {loading ? (
          <div
            className="h-24 animate-pulse rounded-lg bg-ui-bg-subtle"
            aria-label="Loading templates"
          />
        ) : templates.length === 0 ? (
          <Text>
            No templates yet. Create your first payment terms using the form
            above.
          </Text>
        ) : (
          templates.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-ui-border-base p-4"
            >
              <div>
                <Text>
                  {t.label} · version {t.version}
                </Text>
                <Text size="small">
                  {t.code} · {t.terms.installments.length} installment(s)
                </Text>
              </div>
              <Button type="button" variant="secondary" onClick={() => load(t)}>
                Create version from template
              </Button>
            </div>
          ))
        )}
      </section>
    </Container>
  );
};
export default PaymentTerms;
export const config = defineRouteConfig({ label: "Payment terms" });
