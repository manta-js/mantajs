import EntityPicker from "./entity-picker";
import VariantPicker from "./variant-picker";
import ResourceName from "./resource-name";
import { canSaveRule, lotExamples, ruleWriteBody, type AdminRule as Rule } from "./rule-form";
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
const blank = (): Rule => ({
  rule_key: `rule_${crypto.randomUUID().replaceAll("-", "")}`,
  name: "",
  kind: "quantity",
  product_id: "",
  variant_id: null,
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
  default: "Store fallback (no applicable list)",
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
    [listError, setListError] = useState(""),
    [error, setError] = useState(""),
    [editing, setEditing] = useState<Rule | null>(null),
    [reason, setReason] = useState(""),
    [saving, setSaving] = useState(false),
    [reload, setReload] = useState(0),
    [requestKey, setRequestKey] = useState<string | null>(null);
  const mutationReady = featureEnabled === true && enabled === true && !loading && !listError;
  useEffect(() => {
    // Wait for parent feature permissions before loading rules.
    if (featureEnabled === null) {
      setEnabled(null);
      setLoading(true);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setListError("");
    request(`/admin/b2b/purchase-rule-lists?limit=20&offset=${offset}`, {
      signal: abort.signal,
    })
      .then((data) => {
        if (!abort.signal.aborted) {
          setEnabled(data.enabled);
          setRows(data.rules.map((rule: Rule) => ({...rule,variant_id:rule.variant_id ?? null})));
          setCount(data.count);
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setListError(e.message);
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
    if (!editing || saving || !mutationReady || !canSaveRule(editing, reason)) return;
    setSaving(true);
    setError("");
    const key = requestKey ?? crypto.randomUUID();
    setRequestKey(key);
    try {
      await request("/admin/b2b/purchase-rule-lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ruleWriteBody(editing, reason, key)),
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
    <Container id="purchase-rule-lists" className="min-w-0 scroll-mt-6">
      <div className="flex items-start justify-between gap-4">
        <Heading level="h2">Variant lots and order minimums</Heading>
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
        when no list has a value. Each variant has its own purchase lot: a lot of 2 allows 2, 4, 6… Units of different variants never combine. Without a rule the lot is 1. No amount rule means no order minimum.
      </Text>
      {enabled === false && (
        <Text>
          Purchase Rules is disabled. Rule history remains available; new
          changes require enabling the feature.
        </Text>
      )}
      {listError && (
        <Text role="alert" className="text-ui-fg-error">
          {listError}
        </Text>
      )}
      {loading ? (
        <Text>Loading rules…</Text>
      ) : listError ? (
        <Button type="button" variant="secondary" onClick={() => setReload((n) => n + 1)}>Retry rules</Button>
      ) : (
        <>
          <div className="max-w-full overflow-x-auto" role="region" aria-label="Rule lists" tabIndex={0}>
            <Table>
            <Table.Header>
              <Table.Row>
                {["Name", "Rule", "Audience", "Lot / minimum", ""].map((h) => (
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
                    {r.kind === "quantity" ? <>
                      <ResourceName kind="product" id={r.product_id ?? ""}/>
                      <Text size="small" className="text-ui-fg-subtle">{r.variant_id
                        ? <ResourceName kind="variant" id={r.variant_id} productId={r.product_id ?? ""}/>
                        : "Inherited by each product variant"}</Text>
                    </> : `Order · ${r.currency_code?.toUpperCase()}`}
                  </Table.Cell>
                  <Table.Cell>
                    {audienceLabels[r.audience]}
                    {r.audience_ids.slice(0, 3).map((id) => <Text key={id} size="small" className="text-ui-fg-subtle"><ResourceName kind={r.audience === "groups" ? "group" : "company"} id={id}/></Text>)}
                    {r.audience_ids.length > 3 && <Text size="small">+{r.audience_ids.length - 3} more</Text>}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge>{r.value === null ? "Inherited" : r.kind === "quantity" ? `Lot of ${r.value}` : r.value}</Badge>
                    {r.kind === "quantity" && r.value && <Text size="small">{lotExamples(r.value).join(", ")}… per variant</Text>}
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
          <Drawer.Content className="overflow-hidden">
            <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event)=>{event.preventDefault();void save();}}>
            <Drawer.Header>
              <Drawer.Title>
                {editing.version ? "Edit rule" : "Create rule"}
              </Drawer.Title>
              <Drawer.Description>
                Configure a variant purchase lot or order amount minimum. Changes retain their actor and reason.
              </Drawer.Description>
            </Drawer.Header>
            <Drawer.Body className="min-h-0 flex-1 overflow-y-auto">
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
                        variant_id: null,
                        value: null,
                        currency_code: v === "amount" ? "eur" : null,
                      })
                    }
                  >
                    <Select.Trigger id="list-kind">
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value="quantity">
                        Variant purchase lot
                      </Select.Item>
                      <Select.Item value="amount">
                        Order minimum amount
                      </Select.Item>
                    </Select.Content>
                  </Select>
                </div>
                {editing.kind === "quantity" ? (
                  <>
                    <EntityPicker
                      kind="product"
                      single
                      selected={editing.product_id ? [editing.product_id] : []}
                      onChange={(ids) => patch({ product_id: ids[0] ?? "", variant_id: null })}
                      disabled={saving || !!editing.version || !mutationReady}
                    />
                    {editing.version && !editing.variant_id ? (
                      <Text size="small">Inherited product lot: applies to each variant separately. Create a new rule to target a specific variant.</Text>
                    ) : (
                      <VariantPicker key={editing.product_id} productId={editing.product_id ?? ""} selected={editing.variant_id} onChange={(variant_id)=>patch({variant_id})} disabled={saving || !!editing.version || !mutationReady}/>
                    )}
                  </>
                ) : (
                  <div>
                    <Label htmlFor="list-currency">Currency</Label>
                    <Input
                      id="list-currency"
                      value={editing.currency_code ?? ""}
                      disabled={saving || !!editing.version || !mutationReady}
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
                    disabled={saving || !mutationReady}
                  />
                )}
                <div>
                  <Label htmlFor="list-value">
                    {editing.kind === "quantity" ? "Purchase lot per variant" : "Minimum amount"}
                  </Label>
                  <Input
                    id="list-value"
                    inputMode={editing.kind === "quantity" ? "numeric" : "decimal"}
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
                      ? "Positive whole lot; without a rule the lot is 1. Variants never combine."
                      : "Zero explicitly disables the minimum."}
                  </Text>
                  {editing.kind === "quantity" && lotExamples(editing.value).length > 0 && <Text aria-live="polite" size="small">Allowed quantities: {lotExamples(editing.value).join(", ")}… for this variant.</Text>}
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
                {history.length > 0 && (
                  <div>
                    <Heading level="h3">Change history</Heading>
                    <div className="max-w-full overflow-x-auto" role="region" aria-label="Rule change history" tabIndex={0}>
                      <Table>
                      <Table.Header>
                        <Table.Row>
                          <Table.HeaderCell>Version</Table.HeaderCell>
                          <Table.HeaderCell>Lot / minimum</Table.HeaderCell>
                          <Table.HeaderCell>Reason</Table.HeaderCell>
                          <Table.HeaderCell>Actor</Table.HeaderCell>
                        </Table.Row>
                      </Table.Header>
                      <Table.Body>
                        {history.map((row) => (
                          <Table.Row key={row.version}>
                            <Table.Cell>{row.version}</Table.Cell>
                            <Table.Cell>{row.value === null ? "Inherited" : row.kind === "quantity" ? `Lot of ${row.value}` : row.value}</Table.Cell>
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
            <Drawer.Footer>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => setEditing(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    isLoading={saving}
                    disabled={
                      !canSaveRule(editing, reason) || !mutationReady
                    }
                  >
                    Save rule
                  </Button>
            </Drawer.Footer>

            </form>
          </Drawer.Content>
        </Drawer>
      )}
    </Container>
  );
}
