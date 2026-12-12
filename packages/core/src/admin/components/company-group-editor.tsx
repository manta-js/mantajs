import { KeyboundForm } from "@medusajs/dashboard/components";
import { useUnsavedForm } from "./unsaved-form";
import { coreLabel, useCoreLocale } from "../i18n/core-labels";
import { useState } from "react";
import {
  Button,
  Drawer,
  Input,
  Label,
  Text,
  Textarea,
  toast,
} from "@medusajs/ui";
import { api, Row } from "../lib/api";
export function CompanyGroupEditor({
  group,
  onClose,
  onSaved,
}: {
  group?: Row;
  onClose: () => void;
  onSaved: (group: Row) => void;
}) {
  useCoreLocale();
  const [name, setName] = useState(group?.name || "");
  const [description, setDescription] = useState(group?.description || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const unsaved = useUnsavedForm(name !== (group?.name || "") || description !== (group?.description || ""), busy);
  const close = async () => { if (await unsaved.confirmClose()) onClose(); };
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setError(coreLabel("Enter the company group name."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { company_group } = await api(
        `/admin/b2b/company-groups${group ? `/${group.id}` : ""}`,
        "POST",
        { name: name.trim(), description: description.trim() || null },
      );
      toast.success(group ? coreLabel("Company group updated") : coreLabel("Company group created"));
      unsaved.markSaved();
      onSaved(company_group);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open) void close();
      }}
    >
      <Drawer.Content>
        {unsaved.guard}
        <Drawer.Header>
          <Drawer.Title>
            {coreLabel(group ? "Edit company group" : "Create company group")}
          </Drawer.Title>
          <Drawer.Description>{coreLabel("Group companies to target native price lists and promotions.")}</Drawer.Description>
        </Drawer.Header>
        <Drawer.Body>
          <KeyboundForm
            id="company-group-editor"
            noValidate
            onSubmit={save}
            className="flex flex-col gap-y-6"
          >
            {error && (
              <Text role="alert" size="small" className="text-ui-fg-error">
                {error}
              </Text>
            )}
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="company-group-name">{coreLabel("Name")}</Label>
              <Input
                id="company-group-name"
                value={name}
                maxLength={200}
                aria-invalid={Boolean(error && !name.trim())}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="company-group-description">{coreLabel("Description")}</Label>
              <Textarea
                id="company-group-description"
                value={description}
                maxLength={2000}
                disabled={busy}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
          </KeyboundForm>
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            size="small"
            variant="secondary"
            disabled={busy}
            onClick={() => { void close(); }}
          >
            {coreLabel("Cancel")}
          </Button>
          <Button
            size="small"
            form="company-group-editor"
            type="submit"
            isLoading={busy}
          >
            {coreLabel(group ? "Save" : "Create company group")}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
}
