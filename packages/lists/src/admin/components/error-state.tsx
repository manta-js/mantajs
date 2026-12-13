import { label, useListsLocale } from "../i18n";
import { Alert, Button } from "@medusajs/ui";
export function ErrorState({ error, retry }: { error: string; retry?: () => void }) {
  useListsLocale();
  return error ? <div className="px-6 py-4"><Alert variant="error">{error}</Alert>{retry && <Button className="mt-2" variant="secondary" onClick={retry}>{label("Retry")}</Button>}</div> : null;
}
