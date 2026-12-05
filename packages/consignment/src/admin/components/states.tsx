import { Button, Text } from "@medusajs/ui";
export function LoadState({
  pending,
  error,
  retry,
}: {
  pending: boolean;
  error: Error | null;
  retry: () => unknown;
}) {
  if (pending)
    return (
      <Text className="px-6 py-4" role="status">
        Loading…
      </Text>
    );
  if (error)
    return (
      <div className="px-6 py-4" role="alert">
        <Text>Unable to load data. Please try again.</Text>
        <Button variant="secondary" size="small" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  return null;
}
