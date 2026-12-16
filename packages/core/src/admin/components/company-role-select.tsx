import { useId, useState } from "react";
import { Button, Drawer, Label, Select, Text, toast } from "@medusajs/ui";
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

/** Membership roles are read-only table data. Editing belongs to the row menu. */
export function CompanyBuyerRoleCell({ role }: { role?: CompanyRole }) {
  useCoreLocale();
  return <>{companyRoleLabel(role ?? "admin")}</>;
}

/** An accepted membership has its own role; changing it never changes the Customer identity. */
export function CompanyBuyerRoleEditor({ companyId, customerId, role, editable, onRefresh, onClose }: {
  companyId: string; customerId: string; role?: CompanyRole; editable: boolean; onRefresh: () => void; onClose: () => void;
}) {
  useCoreLocale();
  const current = role ?? "admin";
  const [selected, setSelected] = useState<CompanyRole>(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!editable) return null;
  return <Drawer open onOpenChange={open => { if (!open && !busy) onClose(); }}><Drawer.Content>
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={async event => {
      event.preventDefault();
      if (!editable || selected === current || busy) return;
      setBusy(true); setError("");
      try {
        await api(`/admin/b2b/companies/${encodeURIComponent(companyId)}/buyers/${encodeURIComponent(customerId)}/role`, "POST", { role: selected });
        onRefresh(); toast.success(coreLabel("Role updated")); onClose();
      } catch (cause) { const message = cause instanceof Error ? cause.message : coreLabel("Role could not be updated"); setError(message); toast.error(message); }
      finally { setBusy(false); }
    }}>
      <Drawer.Header><Drawer.Title>{coreLabel("Edit role")}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="min-h-0 flex-1 overflow-y-auto"><CompanyRoleSelect value={selected} onChange={setSelected} disabled={busy} />{error && <Text role="alert" size="small" className="mt-4 text-ui-fg-error">{error}</Text>}</Drawer.Body>
      <Drawer.Footer><Button size="small" variant="secondary" type="button" disabled={busy} onClick={onClose}>{coreLabel("Cancel")}</Button><Button size="small" type="submit" disabled={busy || selected === current} isLoading={busy}>{coreLabel("Save")}</Button></Drawer.Footer>
    </form>
  </Drawer.Content></Drawer>;
}
