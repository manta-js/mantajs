import { usePermissions } from "@medusajs/dashboard/hooks";
import { coreLabel } from "../i18n/core-labels";
import { Input, Label, Select, Text } from "@medusajs/ui";
import { useEffect } from "react";
import { useResource } from "../lib/api";
export function CurrencySelect({
  value,
  onChange,
  id,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  id: string;
  disabled?: boolean;
}) {
  const { hasPermission } = usePermissions();
  const canReadStore = hasPermission("store:read");
  const { data, loading, error } = useResource(
    canReadStore ? "/admin/stores?fields=*supported_currencies" : null,
  );
  const currencies = (data?.stores?.[0]?.supported_currencies || []) as {
    currency_code: string;
    is_default?: boolean;
  }[];
  useEffect(() => {
    if (!value && currencies.length)
      onChange(
        (currencies.find((row) => row.is_default) || currencies[0])
          .currency_code,
      );
  }, [data, value]);
  const codes = [
    ...new Set([
      ...currencies.map((row) => row.currency_code),
      ...(value ? [value] : []),
    ]),
  ];
  return (
    <div className="flex flex-col gap-y-2">
      <Label htmlFor={id}>{coreLabel("Currency")}</Label>
      {!canReadStore ? <>
        <Input id={id} value={value} disabled={disabled} maxLength={3} pattern="[A-Za-z]{3}" autoComplete="off" placeholder="EUR" onChange={event => onChange(event.target.value.toLowerCase())} />
        <Text size="small" className="text-ui-fg-subtle">{coreLabel("Enter a three-letter currency code.")}</Text>
      </> : <Select
        value={value || undefined}
        onValueChange={onChange}
        disabled={disabled || loading}
      >
        <Select.Trigger id={id}>
          <Select.Value
            placeholder={loading ? coreLabel("Loading currencies…") : coreLabel("Select currency")}
          />
        </Select.Trigger>
        <Select.Content>
          {codes.map((code) => (
            <Select.Item value={code} key={code}>
              {code.toUpperCase()}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>}
      {canReadStore && error && (
        <Text size="small" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {canReadStore && !loading && !error && !codes.length && (
        <Text size="small" className="text-ui-fg-subtle">{coreLabel("Configure supported currencies in Settings → Store.")}</Text>
      )}
    </div>
  );
}
