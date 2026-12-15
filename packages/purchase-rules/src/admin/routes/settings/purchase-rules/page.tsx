import RuleLists from "./rule-lists";
import EntityPicker from "./entity-picker";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import {
  Switch,
  Container,
  Heading,
  Text,
  Label,
  Input,
  Button,
  Select,
  Table,
  Badge,
  toast,
} from "@medusajs/ui";
import { useEffect, useState } from "react";
type Scope = "shop" | "company" | "cart";
type Policy = {
  id: string;
  amount: string | number | null;
  currency_code: string;
  version: number;
  scope: Scope;
  scope_id: string;
  reason: string;
  actor_id: string;
  actor_type: "user" | "api-key";
  created_at: string;
};
type Result = {
  enabled: boolean;
  policy: Policy | null;
  history: Policy[];
  count: number;
};
async function request(url: string, options: RequestInit = {}) {
  const response = await fetch(url, { credentials: "include", ...options });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.message ?? "Purchase rules request failed");
  return result;
}
const labels = { shop: "Store", company: "Company", cart: "Cart exception" };
const PurchaseRulesPage = () => {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [featureSaving, setFeatureSaving] = useState(false);
  const [featureError, setFeatureError] = useState<string | null>(null);
  const [featureReload, setFeatureReload] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setFeatureError(null);
    request("/admin/b2b/purchase-rules/settings", { signal: abort.signal })
      .then((value) => {
        if (typeof value.enabled !== "boolean")
          throw new Error("Purchase Rules setting is unavailable");
        if (!abort.signal.aborted) setEnabled(value.enabled);
      })
      .catch((error) => {
        if (!abort.signal.aborted) setFeatureError(error.message);
      });
    return () => abort.abort();
  }, [featureReload]);
  const toggle = async (value: boolean) => {
    if (enabled === null || featureSaving) return;
    setFeatureSaving(true);
    setFeatureError(null);
    try {
      const result = await request("/admin/b2b/purchase-rules/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: value }),
      });
      if (typeof result.enabled !== "boolean")
        throw new Error("Purchase Rules setting is unavailable");
      setEnabled(result.enabled);
      setReload((n) => n + 1);
      toast.success(
        result.enabled ? "Purchase Rules enabled" : "Purchase Rules disabled",
      );
    } catch (error) {
      setFeatureError(
        error instanceof Error
          ? error.message
          : "Unable to update Purchase Rules",
      );
    } finally {
      setFeatureSaving(false);
    }
  };
  const [scope, setScope] = useState<Scope>("shop");
  const [target, setTarget] = useState("default");
  const [currency, setCurrency] = useState("eur");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [data, setData] = useState<Result | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const selectedKey = `${scope}:${target}:${currency}`;
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [requestKey, setRequestKey] = useState<string | null>(null);
  useEffect(() => {
    if (!target || !/^[a-z]{3}$/.test(currency)) {
      setData(null);
      return;
    }
    const abort = new AbortController();
    setLoading(true);
    setLoadedKey(null);
    setData(null);
    setError(null);
    setReason("");
    setRequestKey(null);
    const query = new URLSearchParams({
      scope,
      scope_id: target,
      currency_code: currency,
    });
    request(`/admin/b2b/purchase-rules?${query}`, { signal: abort.signal })
      .then((result: Result) => {
        if (!abort.signal.aborted) {
          setData(result);
          setLoadedKey(`${scope}:${target}:${currency}`);
          setAmount(
            result.policy?.amount == null ? "" : String(result.policy.amount),
          );
        }
      })
      .catch((err: Error) => {
        if (!abort.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [scope, target, currency, reload]);
  const save = async () => {
    if (
      !data ||
      !data.enabled ||
      enabled !== true ||
      loadedKey !== selectedKey ||
      saving ||
      featureSaving
    )
      return;
    setSaving(true);
    setError(null);
    const key = requestKey ?? crypto.randomUUID();
    setRequestKey(key);
    try {
      await request("/admin/b2b/purchase-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          scope_id: target,
          currency_code: currency,
          amount: amount === "" ? null : amount,
          expected_version: data.policy?.version ?? 0,
          reason,
          request_key: key,
        }),
      });
      toast.success("Purchase minimum saved");
      setReload((n) => n + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save purchase minimum",
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-y-3">
      <Container className="min-w-0">
        <Heading>Purchase rules</Heading>
        <Text className="mt-2 text-ui-fg-subtle">
          Configure B2B purchase lots and order amount minimums. Product lists
          select products; these rules control the quantities and amounts buyers can order.
        </Text>
        <nav aria-label="Purchase rule sections" className="mt-4 flex flex-wrap gap-4 text-small-plus">
          <a className="text-ui-fg-interactive hover:underline" href="#purchase-rule-lists">Variant lots and targeted minimums</a>
          <a className="text-ui-fg-interactive hover:underline" href="#purchase-order-defaults">Order defaults and cart exceptions</a>
        </nav>
        <div className="flex items-center gap-3 py-4">
          <Switch
            id="purchase-rules-enabled"
            checked={enabled ?? false}
            disabled={enabled === null || featureSaving}
            onCheckedChange={(value) => void toggle(value)}
          />
          <Label htmlFor="purchase-rules-enabled">Enable Purchase Rules</Label>
        </div>
        <Text>
          Variant purchase lots and Company order minimums apply while enabled.
          Deactivation preserves rules and change history, neutralizes minimums,
          and prevents new rule changes until re-enabled.
        </Text>
        {enabled === null && !featureError && (
          <Text>Loading activation setting…</Text>
        )}
        {featureError && (
          <div>
            <Text role="alert" className="text-ui-fg-error">
              {featureError}
            </Text>
            <Button
              variant="secondary"
              disabled={featureSaving}
              onClick={() => setFeatureReload((n) => n + 1)}
            >
              Reload activation setting
            </Button>
          </div>
        )}
      </Container>
      <RuleLists featureEnabled={enabled} />
      <Container id="purchase-order-defaults" className="min-w-0 scroll-mt-6">
        <Heading level="h2">Order defaults and cart exceptions</Heading>
        {data?.enabled === false && (
          <Text>
            Purchase Rules is disabled. History remains available; enable the
            feature before saving changes.
          </Text>
        )}
        <Text className="text-ui-fg-subtle">
          Set a store fallback or an audited exception for one company cart.
          Use the rule list above for all-B2B, company group or company targeting.
          A cart exception changes only the order amount minimum, never its purchase lots.
        </Text>
        <div className="grid gap-4 py-6 md:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-scope">Applies to</Label>
            <Select
              value={scope}
              onValueChange={(value) => {
                setScope(value as Scope);
                setTarget(value === "shop" ? "default" : "");
              }}
              disabled={saving}
            >
              <Select.Trigger id="rule-scope">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {Object.entries(labels).map(([value, label]) => (
                  <Select.Item key={value} value={value}>
                    {label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          {scope === "shop" ? (
            <div className="flex flex-col gap-2"><Label>Store scope</Label><Text>Default B2B order minimum</Text></div>
          ) : (
            <EntityPicker
              key={scope}
              kind={scope === "company" ? "company" : "cart"}
              single
              selected={target ? [target] : []}
              onChange={(ids) => setTarget(ids[0] ?? "")}
              onSelect={(record) => {
                if (scope === "cart" && /^[a-z]{3}$/.test(record.currency_code ?? "")) setCurrency(record.currency_code!);
              }}
              disabled={saving}
            />
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-currency">Currency</Label>
            <Input
              id="rule-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toLowerCase())}
              maxLength={3}
              disabled={saving}
            />
          </div>
        </div>
        {loading && <Text>Loading purchase rules…</Text>}
        {error && (
          <div>
            <Text className="text-ui-fg-error" role="alert">
              {error}
            </Text>
            <Button
              variant="secondary"
              onClick={() => setReload((n) => n + 1)}
              disabled={saving}
            >
              Reload rules
            </Button>
          </div>
        )}
        {!loading && data && loadedKey === selectedKey && (
          <div className="flex flex-col gap-4 border-t border-ui-border-base pt-5">
            <div>
              <Badge color="grey">Version {data.policy?.version ?? 0}</Badge>
              <Text className="mt-2 text-ui-fg-subtle">
                Calculated on merchandise after discounts, excluding taxes and
                shipping. A blank minimum inherits; zero explicitly removes the
                minimum.
              </Text>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-amount">
                Minimum amount ({currency.toUpperCase()})
              </Label>
              <Input
                id="rule-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setRequestKey(null);
                }}
                disabled={saving}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="rule-reason">Reason for this change</Label>
              <Input
                id="rule-reason"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setRequestKey(null);
                }}
                maxLength={1000}
                disabled={saving}
              />
            </div>
            <div className="flex justify-end">
              <Button
                onClick={save}
                isLoading={saving}
                disabled={!reason.trim() || !data.enabled || enabled !== true || featureSaving}
              >
                Save minimum
              </Button>
            </div>
          </div>
        )}
      </Container>
      {data && loadedKey === selectedKey && (
        <Container className="min-w-0">
          <Heading level="h2">Change history</Heading>
          <Text className="mb-4 text-ui-fg-subtle">
            Latest 20 of {data.count} changes. Previous versions are retained
            with the actor and reason.
          </Text>
          <div
            className="max-w-full overflow-x-auto"
            role="region"
            aria-label="Purchase minimum change history"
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
                {data.history.map((row) => (
                  <Table.Row key={row.id}>
                    <Table.Cell>{row.version}</Table.Cell>
                    <Table.Cell>
                      {row.amount == null
                        ? "Inherited"
                        : `${row.amount} ${row.currency_code.toUpperCase()}`}
                    </Table.Cell>
                    <Table.Cell>{row.reason}</Table.Cell>
                    <Table.Cell>
                      {row.actor_type === "api-key" ? "API key" : "User"} ·{" "}
                      {row.actor_id}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
          {data.history.length === 0 && (
            <Text className="py-4 text-ui-fg-subtle">
              No minimum has been configured here.
            </Text>
          )}
        </Container>
      )}
    </div>
  );
};
export default PurchaseRulesPage;
export const config = defineRouteConfig({ label: "Purchase rules" });
