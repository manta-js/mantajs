import { useId, useState } from "react";
import { Label, Select, Text, toast } from "@medusajs/ui";
import { coreLabel, useCoreLocale } from "../i18n/core-labels";
import { api } from "../lib/api";

export type CompanyRole = "admin" | "employee";
export const companyRoleLabel = (role: CompanyRole) =>
  coreLabel(role === "employee" ? "Member" : "Admin");

export function CompanyRoleSelect({ value, onChange, disabled = false, hint = true }: {
  value: CompanyRole;
  onChange: (value: CompanyRole) => void;
  disabled?: boolean;
  hint?: boolean;
}) {
  useCoreLocale();
  const id = useId();
  return <div className="flex flex-col gap-y-2">
    <Label htmlFor={id}>{coreLabel("Role")}</Label>
    <Select value={value} onValueChange={value => onChange(value as CompanyRole)} disabled={disabled}>
      <Select.Trigger id={id} aria-label={coreLabel("Role")}><Select.Value /></Select.Trigger>
      <Select.Content>
        <Select.Item value="admin">{companyRoleLabel("admin")}</Select.Item>
        <Select.Item value="employee">{companyRoleLabel("employee")}</Select.Item>
      </Select.Content>
    </Select>
    {hint && <Text size="small" className="text-ui-fg-subtle">{coreLabel(value === "admin"
      ? "Company admins can manage members and place orders."
      : "Members can place orders. When purchase approvals are configured, an allowance or approval may be required.")}</Text>}
  </div>;
}

/** An accepted membership has its own role; changing it never changes the Customer identity. */
export function CompanyBuyerRoleCell({ companyId, customerId, role, editable, onRefresh }: {
  companyId: string; customerId: string; role?: CompanyRole; editable: boolean; onRefresh: () => void;
}) {
  useCoreLocale();
  const [busy, setBusy] = useState(false);
  const current = role ?? "admin";
  if (!editable) return <>{companyRoleLabel(current)}</>;
  return <div className="min-w-36" onClick={event => event.stopPropagation()}>
    <Select value={current} disabled={busy} onValueChange={async next => {
      if (next === current || busy) return;
      setBusy(true);
      try {
        await api(`/admin/b2b/companies/${encodeURIComponent(companyId)}/buyers/${encodeURIComponent(customerId)}/role`, "POST", { role: next });
        onRefresh(); toast.success(coreLabel("Role updated"));
      } catch (error) { toast.error(error instanceof Error ? error.message : coreLabel("Role could not be updated")); }
      finally { setBusy(false); }
    }}>
      <Select.Trigger aria-label={coreLabel("Role")}><Select.Value /></Select.Trigger>
      <Select.Content><Select.Item value="admin">{companyRoleLabel("admin")}</Select.Item><Select.Item value="employee">{companyRoleLabel("employee")}</Select.Item></Select.Content>
    </Select>
  </div>;
}
