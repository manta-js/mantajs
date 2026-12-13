import { Alert, Button } from "@medusajs/ui";
export function ErrorState({ error, retry }: { error: string; retry?: () => void }) {
  return error ? <div className="px-6 py-4"><Alert variant="error">{error}</Alert>{retry && <Button className="mt-2" variant="secondary" onClick={retry}>Retry</Button>}</div> : null;
}
