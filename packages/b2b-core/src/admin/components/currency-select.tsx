import { Label, Select, Text } from "@medusajs/ui";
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
  const { data, loading, error } = useResource(
    "/admin/stores?fields=*supported_currencies",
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
      <Label htmlFor={id}>Currency</Label>
      <Select
        value={value || undefined}
        onValueChange={onChange}
        disabled={disabled || loading}
      >
        <Select.Trigger id={id}>
          <Select.Value
            placeholder={loading ? "Loading currencies…" : "Select currency"}
          />
        </Select.Trigger>
        <Select.Content>
          {codes.map((code) => (
            <Select.Item value={code} key={code}>
              {code.toUpperCase()}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
      {error && (
        <Text size="small" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {!loading && !error && !codes.length && (
        <Text size="small" className="text-ui-fg-subtle">
          Configure supported currencies in Settings → Store.
        </Text>
      )}
    </div>
  );
}
