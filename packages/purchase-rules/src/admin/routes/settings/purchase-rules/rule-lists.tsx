import EntityPicker from "./entity-picker";
import {
  Drawer,
  Button,
  Container,
  Heading,
  Text,
  Table,
  Input,
  Select,
  Label,
  Badge,
  toast,
} from "@medusajs/ui";
import { useEffect, useState } from "react";
type Rule = {
  rule_key: string;
  name: string;
  kind: "quantity" | "amount";
  product_id: string | null;
  currency_code: string | null;
  audience: "default" | "all_b2b" | "groups" | "companies";
  audience_ids: string[];
  value: string | null;
  version: number;
};
const blank = (): Rule => ({
  rule_key: `rule_${crypto.randomUUID().replaceAll("-", "")}`,
  name: "",
  kind: "quantity",
  product_id: "",
  currency_code: null,
  audience: "all_b2b",
  audience_ids: [],
  value: null,
  version: 0,
});
async function request(path: string, init: RequestInit = {}) {
  const res = await fetch(path, { credentials: "include", ...init });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? "Unable to load rules");
  return data;
}
const audienceLabels = {
  default: "Fallback (no applicable list)",
  all_b2b: "All B2B companies",
  groups: "Company groups",
  companies: "Companies",
};
export default function RuleLists({ featureEnabled = null }: { featureEnabled?: boolean | null }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [history, setHistory] = useState<
    Array<Rule & { reason: string; actor_id: string; actor_type: string }>
  >([]);
  const [rows, setRows] = useState<Rule[]>([]),
    [count, setCount] = useState(0),
    [offset, setOffset] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [editing, setEditing] = useState<Rule | null>(null),
    [reason, setReason] = useState(""),
    [saving, setSaving] = useState(false),
    [reload, setReload] = useState(0),
    [requestKey, setRequestKey] = useState<string | null>(null);
  const mutationReady = featureEnabled === true && enabled === true && !loading;
  useEffect(() => {
    // Do not start a request that the initial settings response would immediately abort.
    if (featureEnabled === null) {
      setEnabled(null);
      setLoading(true);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    request(`/admin/b2b/purchase-rule-lists?limit=20&offset=${offset}`, {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) {
          setEnabled(data.enabled);
          setRows(data.rules);
          setCount(data.count);
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [offset, reload, featureEnabled]);
  useEffect(() => {
    setHistory([]);
    if (!editing?.version) return;
    const abort = new AbortController();
    request(
      `/admin/b2b/purchase-rule-lists?rule_key=${encodeURIComponent(editing.rule_key)}&limit=20`,
      { signal: abort.signal },
    )
      .then((data) => {
        if (!abort.signal.aborted) setHistory(data.history);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => abort.abort();
  }, [editing?.rule_key, editing?.version]);
  const patch = (fields: Partial<Rule>) => {
    setEditing((r) => (r ? { ...r, ...fields } : r));
    setRequestKey(null);
  };
  const save = async () => {
    if (!editing || saving || !mutationReady) return;
    setSaving(true);
    setError("");
    const key = requestKey ?? crypto.randomUUID();
    setRequestKey(key);
    try {
      const { version, ...rule } = editing;
      await request("/admin/b2b/purchase-rule-lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...rule,
          product_id: rule.kind === "quantity" ? rule.product_id : null,
          currency_code: rule.kind === "amount" ? rule.currency_code : null,
          expected_version: version,
          reason,
          request_key: key,
        }),
      });
      toast.success("Purchase rule saved");
      setEditing(null);
      setReason("");
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save rule");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Container className="min-w-0">
      <div className="flex items-start justify-between gap-4">
        <Heading level="h2">Rule lists and product defaults</Heading>
        <Button
          className="shrink-0"
          variant="secondary"
          disabled={!mutationReady}
          onClick={() => {
            setEditing(blank());
            setReason("");
            setRequestKey(null);
          }}
        >
          Create rule
        </Button>
      </div>
      <Text className="text-ui-fg-subtle my-3">
        The lowest value from applicable lists wins. A fallback applies only
        when no list has a value. Product quantities include all its variants;
        without a rule the minimum is 1. No amount rule means no order minimum.
      </Text>
      {enabled === false && (
        <Text>
          Purchase Rules is disabled. Rule history remains available; new
          changes require enabling the feature.
        </Text>
      )}
      {error && (
        <Text role="alert" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {loading ? (
        <Text>Loading rules…</Text>
      ) : (
        <>
          <div
            className="max-w-full overflow-x-auto"
            role="region"
            aria-label="Rule lists"
            tabIndex={0}
          >
            <Table>
              <Table.Header>
                <Table.Row>
                  {["Name", "Rule", "Audience", "Minimum", ""].map((h) => (
                    <Table.HeaderCell key={h}>{h}</Table.HeaderCell>
                  ))}
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {rows.map((r) => (
                  <Table.Row key={r.rule_key}>
                    <Table.Cell>
                      {r.name}
                      <Text size="small">Version {r.version}</Text>
                    </Table.Cell>
                    <Table.Cell>
                      {r.kind === "quantity"
                        ? `Product ${r.product_id}`
                        : `Order · ${r.currency_code?.toUpperCase()}`}
                    </Table.Cell>
                    <Table.Cell>
                      {audienceLabels[r.audience]}
                      <Text size="small">{r.audience_ids.join(", ")}</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Badge>{r.value ?? "Inherited"}</Badge>
                    </Table.Cell>
                    <Table.Cell>
                      <Button
                        variant="secondary"
                        size="small"
                        onClick={() => {
                          setEditing({ ...r });
                          setReason("");
                          setRequestKey(null);
                        }}
                      >
                        Edit
                      </Button>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
          {!rows.length && <Text className="py-4">No rule lists yet.</Text>}
          <div className="flex justify-end gap-3 mt-4">
            <Text>{count} rules</Text>
            <Button
              variant="secondary"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((n) => Math.max(0, n - 20))}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={offset + 20 >= count || loading}
              onClick={() => setOffset((n) => n + 20)}
            >
              Next
            </Button>
            <Button variant="secondary" onClick={() => setReload((n) => n + 1)}>
              Reload
            </Button>
          </div>
        </>
      )}
      {editing && (
        <Drawer
          open
          onOpenChange={(open) => {
            if (!open && !saving) setEditing(null);
          }}
        >
          <Drawer.Content>
            <Drawer.Header>
              <Drawer.Title>
                {editing.version ? "Edit rule" : "Create rule"}
              </Drawer.Title>
              <Drawer.Description>
                Configure a minimum and retain the reason in its history.
              </Drawer.Description>
            </Drawer.Header>
            <Drawer.Body>
              <div className="flex flex-col gap-4">
                {error && (
                  <Text role="alert" className="text-ui-fg-error">
                    {error}
                  </Text>
                )}
                <div>
                  <Label htmlFor="list-name">Name</Label>
                  <Input
                    id="list-name"
                    value={editing.name}
                    disabled={saving}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="list-kind">Rule</Label>
                  <Select
                    value={editing.kind}
                    disabled={saving || !!editing.version}
                    onValueChange={(v) =>
                      patch({
                        kind: v as Rule["kind"],
                        product_id: v === "quantity" ? "" : null,
                        currency_code: v === "amount" ? "eur" : null,
                      })
                    }
                  >
                    <Select.Trigger id="list-kind">
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value="quantity">
                        Product minimum quantity
                      </Select.Item>
                      <Select.Item value="amount">
                        Order minimum amount
                      </Select.Item>
                    </Select.Content>
                  </Select>
                </div>
                {editing.kind === "quantity" ? (
                  <EntityPicker
                    kind="product"
                    single
                    selected={editing.product_id ? [editing.product_id] : []}
                    onChange={(ids) => patch({ product_id: ids[0] ?? "" })}
                    disabled={saving || !!editing.version || !enabled}
                  />
                ) : (
                  <div>
                    <Label htmlFor="list-currency">Currency</Label>
                    <Input
                      id="list-currency"
                      value={editing.currency_code ?? ""}
                      disabled={saving || !!editing.version || !enabled}
                      onChange={(e) =>
                        patch({ currency_code: e.target.value.toLowerCase() })
                      }
                    />
                  </div>
                )}
                <div>
                  <Label htmlFor="list-audience">Audience</Label>
                  <Select
                    value={editing.audience}
                    disabled={saving || !!editing.version}
                    onValueChange={(v) =>
                      patch({
                        audience: v as Rule["audience"],
                        audience_ids: [],
                      })
                    }
                  >
                    <Select.Trigger id="list-audience">
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      {Object.entries(audienceLabels).map(([v, label]) => (
                        <Select.Item key={v} value={v}>
                          {label}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
                {(editing.audience === "groups" ||
                  editing.audience === "companies") && (
                  <EntityPicker
                    kind={editing.audience === "groups" ? "group" : "company"}
                    selected={editing.audience_ids}
                    onChange={(ids) => patch({ audience_ids: ids })}
                    disabled={saving || !enabled}
                  />
                )}
                <div>
                  <Label htmlFor="list-value">
                    Minimum{" "}
                    {editing.kind === "quantity" ? "quantity" : "amount"}
                  </Label>
                  <Input
                    id="list-value"
                    inputMode="decimal"
                    value={editing.value ?? ""}
                    disabled={saving}
                    onChange={(e) =>
                      patch({
                        value: e.target.value === "" ? null : e.target.value,
                      })
                    }
                  />
                  <Text size="small">
                    Blank inherits.{" "}
                    {editing.kind === "quantity"
                      ? "Positive whole quantity; default 1."
                      : "Zero explicitly disables the minimum."}
                  </Text>
                </div>
                <div>
                  <Label htmlFor="list-reason">Reason for change</Label>
                  <Input
                    id="list-reason"
                    value={reason}
                    disabled={saving}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setRequestKey(null);
                    }}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="secondary"
                    disabled={saving}
                    onClick={() => setEditing(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    isLoading={saving}
                    disabled={
                      !reason.trim() || !editing.name.trim() || !mutationReady
                    }
                    onClick={save}
                  >
                    Save rule
                  </Button>
                </div>
                {history.length > 0 && (
                  <div>
                    <Heading level="h3">Change history</Heading>
                    <div
                      className="max-w-full overflow-x-auto"
                      role="region"
                      aria-label="Rule change history"
                      tabIndex={0}
                    >
                      <Table>
                        <Table.Header>
                          <Table.Row>
                            <Table.HeaderCell>Version</Table.HeaderCell>
                            <Table.HeaderCell>Minimum</Table.HeaderCell>
                            <Table.HeaderCell>Reason</Table.HeaderCell>
                            <Table.HeaderCell>Actor</Table.HeaderCell>
                          </Table.Row>
                        </Table.Header>
                        <Table.Body>
                          {history.map((row) => (
                            <Table.Row key={row.version}>
                              <Table.Cell>{row.version}</Table.Cell>
                              <Table.Cell>{row.value ?? "Inherited"}</Table.Cell>
                              <Table.Cell>{row.reason}</Table.Cell>
                              <Table.Cell>
                                {row.actor_type} · {row.actor_id}
                              </Table.Cell>
                            </Table.Row>
                          ))}
                        </Table.Body>
                      </Table>
                    </div>
                    <Text size="small">Latest 20 versions.</Text>
                  </div>
                )}
              </div>
            </Drawer.Body>
          </Drawer.Content>
        </Drawer>
      )}
    </Container>
  );
}
