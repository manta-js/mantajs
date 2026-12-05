import { Button, Heading, Text, Input, Label } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
const field =
  "w-full rounded-md border border-ui-border-base bg-ui-bg-field px-3 py-2 text-sm focus:outline focus:outline-2 focus:outline-ui-border-interactive";
type Api = (path: string, method?: string, body?: unknown) => Promise<any>;
export default function PaymentCatalog({
  api,
  templates,
}: {
  api: Api;
  templates: any[];
}) {
  const [catalog, setCatalog] = useState<any[]>([]),
    [providers, setProviders] = useState<any[]>([]),
    [companies, setCompanies] = useState<any[]>([]),
    [drafts, setDrafts] = useState<any[]>([]);
  const [code, setCode] = useState(""),
    [label, setLabel] = useState(""),
    [provider, setProvider] = useState(""),
    [kind, setKind] = useState("immediate"),
    [template, setTemplate] = useState(""),
    [instrument, setInstrument] = useState("native"),
    [defaultEnabled, setDefaultEnabled] = useState(false),
    [inlineTerms, setInlineTerms] = useState<any>(null),
    [instructions, setInstructions] = useState("");
  const [company, setCompany] = useState(""),
    [resource, setResource] = useState(""),
    [rules, setRules] = useState<Record<string, string>>({}),
    [effective, setEffective] = useState<any>(null),
    [legacy, setLegacy] = useState<any[]>([]);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const epoch = useRef(0);
  const endpoint = company
    ? `/admin/b2b/companies/${encodeURIComponent(company)}${resource ? `/orders/${encodeURIComponent(resource)}` : ""}/payment-overrides`
    : "";
  const reload = async () => {
    const [c, co, dr] = await Promise.all([
      api("/admin/b2b/payment-catalog"),
      api("/admin/b2b/companies"),
      api(
        "/admin/draft-orders?limit=100&order=-created_at&fields=id,display_id,metadata",
      ),
    ]);
    setCatalog(c.catalog.methods);
    setProviders(c.providers);
    setCompanies(co.companies);
    setDrafts(dr.draft_orders);
  };
  useEffect(() => {
    reload()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const stamp = ++epoch.current;
    setEffective(null);
    setRules({});
    setLegacy([]);
    setError("");
    if (!endpoint) return;
    Promise.all([
      api(endpoint),
      api(
        `/admin/b2b/companies/${encodeURIComponent(company)}/payment-options`,
      ),
    ])
      .then(([r, p]) => {
        if (stamp !== epoch.current) return;
        setRules(
          Object.fromEntries(
            r.override.overrides.map((v: any) => [
              v.code,
              v.enabled ? "allow" : "deny",
            ]),
          ),
        );
        setEffective(r.effective);
        setLegacy(p.company_methods ?? p.payment_options);
      })
      .catch((e) => {
        if (stamp === epoch.current) setError(e.message);
      });
    return () => {
      epoch.current++;
    };
  }, [endpoint]);
  const definitions = [
    ...new Map([...catalog, ...legacy].map((m) => [m.code, m])).values(),
  ];
  const saveCatalog = async (methods: any[]) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/admin/b2b/payment-catalog", "POST", { methods });
      await reload();
      setNotice("Catalog saved. Accepted orders retain their terms.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = {
      code,
      label,
      provider_id: provider,
      kind,
      default_enabled: defaultEnabled,
      ...(template
        ? { template_id: template }
        : inlineTerms
          ? { terms: inlineTerms }
          : {}),
      ...(instructions ? { instructions } : {}),
      ...(instrument !== "native"
        ? {
            provider_data: {
              payment_method_types: [instrument],
              automatic_payment_methods: { enabled: false },
              ...(instrument === "sepa_debit"
                ? { capture_method: "automatic" }
                : {}),
            },
          }
        : {}),
    };
    const existing = catalog.filter((m) => m.code !== code);
    await saveCatalog([...existing, method]);
  };
  const saveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!endpoint) return;
    const stamp = epoch.current;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api(endpoint, "POST", {
        overrides: Object.entries(rules)
          .filter(([, v]) => v !== "inherit")
          .map(([code, v]) => ({ code, enabled: v === "allow" })),
      });
      if (stamp === epoch.current) {
        setEffective(result.effective);
        setNotice(
          resource
            ? "Exception saved for this quote only."
            : "Company rules saved.",
        );
      }
    } catch (e: any) {
      if (stamp === epoch.current) setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="flex flex-col gap-8"
      aria-label="Payment catalog and permissions"
    >
      <div>
        <Heading level="h2">Catalog and permissions</Heading>
        <Text>
          Define store options, then company or quote exceptions. A provider
          disabled in Medusa remains unavailable.
        </Text>
      </div>
      {error && (
        <p role="alert" className="text-ui-fg-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {loading ? (
        <div
          className="h-24 animate-pulse rounded-lg bg-ui-bg-subtle"
          aria-label="Loading catalog"
        />
      ) : (
        <>
          <form
            onSubmit={add}
            className="grid min-w-0 gap-4 rounded-lg border border-ui-border-base p-4 md:grid-cols-3"
          >
            <Label>
              Option code
              <Input
                required
                pattern="[a-z][a-z0-9_]{0,49}"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Label>
            <Label>
              Option name
              <Input
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </Label>
            <Label>
              Payment provider
              <select
                aria-label="Payment provider"
                required
                className={field}
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
                <option value="">Select an installed provider</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id}
                  </option>
                ))}
              </select>
            </Label>
            <Label>
              Commitment
              <select
                aria-label="Commitment"
                className={field}
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="immediate">Immediate authorization</option>
                <option value="deferred">Commercial commitment</option>
              </select>
            </Label>
            <Label>
              Terms template
              <select
                aria-label="Terms template"
                className={field}
                value={template}
                onChange={(e) => {
                  setTemplate(e.target.value);
                  setInlineTerms(null);
                }}
              >
                <option value="">Full payment at confirmation</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} · v{t.version}
                  </option>
                ))}
              </select>
            </Label>
            <Label>
              Stripe payment method
              <select
                aria-label="Stripe payment method"
                className={field}
                value={instrument}
                onChange={(e) => setInstrument(e.target.value)}
              >
                <option value="native">Provider configuration</option>
                <option value="card">Card only</option>
                <option value="sepa_debit">SEPA Direct Debit in EUR</option>
              </select>
            </Label>
            <Label>
              Commercial instructions (optional)
              <Input
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </Label>
            {inlineTerms && (
              <Text>
                This option's custom terms are preserved. Select a template to
                replace them.
              </Text>
            )}
            <Label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={defaultEnabled}
                onChange={(e) => setDefaultEnabled(e.target.checked)}
              />
              Available to companies by default
            </Label>
            <div className="flex items-end">
              <Button type="submit" disabled={busy || !provider}>
                {busy ? "Saving…" : "Add or replace option"}
              </Button>
            </div>
          </form>
          <div className="flex flex-col gap-4">
            {catalog.length === 0 ? (
              <Text>
                No catalog options yet. Existing company agreements remain
                available.
              </Text>
            ) : (
              catalog.map((m) => (
                <div
                  key={m.code}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-ui-border-base p-4"
                >
                  <div>
                    <Text>
                      {m.label} · {m.code}
                    </Text>
                    <Text size="small">
                      {m.provider_id} ·{" "}
                      {m.default_enabled
                        ? "Available by default"
                        : "By permission"}
                    </Text>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        saveCatalog(
                          catalog.map((x) =>
                            x.code === m.code
                              ? { ...x, default_enabled: !x.default_enabled }
                              : x,
                          ),
                        )
                      }
                    >
                      Change default access
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        setCode(m.code);
                        setLabel(m.label);
                        setProvider(m.provider_id);
                        setKind(m.kind);
                        setDefaultEnabled(m.default_enabled);
                        setTemplate(m.terms?.template_id ?? "");
                        setInlineTerms(
                          m.terms?.template_id ? null : (m.terms ?? null),
                        );
                        setInstructions(m.instructions ?? "");
                        setInstrument(
                          m.provider_data?.payment_method_types?.[0] ??
                            "native",
                        );
                        setNotice(
                          "Option loaded. Choose its terms, then save the new definition.",
                        );
                      }}
                    >
                      Edit option
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={saveRules}
            className="flex flex-col gap-4 rounded-lg border border-ui-border-base p-4"
          >
            <Heading level="h3">Permissions and exceptions</Heading>
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              <Label>
                Company
                <select
                  aria-label="Company"
                  className={field}
                  disabled={busy}
                  value={company}
                  onChange={(e) => {
                    setCompany(e.target.value);
                    setResource("");
                  }}
                >
                  <option value="">Select a company</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Label>
              <Label>
                Scope
                <select
                  aria-label="Scope"
                  className={field}
                  value={resource}
                  disabled={!company || busy}
                  onChange={(e) => setResource(e.target.value)}
                >
                  <option value="">All future orders for this company</option>
                  {drafts
                    .filter(
                      (d) => d.metadata?.b2b_context?.company_id === company,
                    )
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        This quote only · #{d.display_id} · {d.id}
                      </option>
                    ))}
                </select>
              </Label>
            </div>
            {!company ? (
              <Text>Select a company to refine permissions.</Text>
            ) : !effective ? (
              <div
                className="h-24 animate-pulse rounded-lg bg-ui-bg-subtle"
                aria-label="Loading permissions"
              />
            ) : (
              <>
                {definitions.map((m) => (
                  <Label key={m.code}>
                    {m.label}
                    <select
                      aria-label={m.label}
                      className={field}
                      disabled={busy}
                      value={rules[m.code] ?? "inherit"}
                      onChange={(e) =>
                        setRules({ ...rules, [m.code]: e.target.value })
                      }
                    >
                      <option value="inherit">Inherit existing rules</option>
                      <option value="allow">Allow</option>
                      <option value="deny">Deny</option>
                    </select>
                  </Label>
                ))}
                <Text>
                  Effective options:{" "}
                  {effective.payment_options
                    .map((m: any) => m.label)
                    .join(", ") || "None"}
                </Text>
                <div>
                  <Button type="submit" disabled={busy}>
                    {busy ? "Saving…" : "Save permissions"}
                  </Button>
                </div>
              </>
            )}
          </form>
          <div className="rounded-lg border border-ui-border-base p-4">
            <Heading level="h3">Choose providers</Heading>
            <Text>
              Card: install the official Stripe provider. Bank transfer: this
              plugin's bank-transfer provider waits for the merchant to record
              receipt of funds. SEPA Direct Debit: use Stripe with a valid
              mandate and webhooks; processing is asynchronous. Payment
              schedules organize receivables; they do not trigger automatic
              charges.
            </Text>
          </div>
        </>
      )}
    </section>
  );
}
