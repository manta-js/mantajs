import { coreLabel, useCoreLocale } from "../i18n/core-labels";
import { useState, type ReactNode } from "react";
import { Button, Drawer, Text } from "@medusajs/ui";

export const EditDrawer = ({
  title,
  onClose,
  onSave,
  children,
  saveDisabled = false,
}: {
  title: string;
  onClose: () => void;
  onSave: (data: FormData) => Promise<unknown>;
  children: ReactNode;
  saveDisabled?: boolean;
}) => {
  useCoreLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Drawer.Content>
        <form
          className="flex h-full flex-col"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy || saveDisabled) return;
            const data = new FormData(event.currentTarget);
            setBusy(true);
            setError("");
            try {
              await onSave(data);
              onClose();
            } catch (reason) {
              setError(
                reason instanceof Error ? reason.message : String(reason),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <Drawer.Header>
            <Drawer.Title>{title}</Drawer.Title>
            <Drawer.Description>
              {coreLabel("Update the details and save your changes.")}
            </Drawer.Description>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-y-4">
            <fieldset className="flex flex-col gap-y-4" disabled={busy}>
              {children}
            </fieldset>
            {error && (
              <Text role="alert" className="text-ui-fg-error">
                {error}
              </Text>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={onClose}
            >
              {coreLabel("Cancel")}
            </Button>
            <Button type="submit" isLoading={busy} disabled={saveDisabled}>
              {coreLabel("Save")}
            </Button>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  );
};
