import { Button, Container, Heading, Text } from "@medusajs/ui";
export function LoadingState() {
  return (
    <Container aria-busy="true" aria-label="Loading portfolio">
      <div className="flex flex-col gap-3">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="bg-ui-bg-subtle h-8 animate-pulse rounded-md"
          />
        ))}
      </div>
    </Container>
  );
}
export function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <Container role="alert" className="flex items-center justify-between gap-4">
      <Text className="text-ui-fg-error">{message}</Text>
      {retry && (
        <Button variant="secondary" size="small" onClick={retry}>
          Retry
        </Button>
      )}
    </Container>
  );
}
export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10">
      <Heading level="h3">{title}</Heading>
      <Text size="small" className="text-ui-fg-subtle text-center">
        {description}
      </Text>
    </div>
  );
}
