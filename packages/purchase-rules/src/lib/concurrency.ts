/** Normalize PostgreSQL/MikroORM unique-constraint errors only. Other failures
 * retain their original cause instead of masquerading as an edit conflict. */
export function isUniqueViolation(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const candidate = current as {
      code?: unknown;
      name?: unknown;
      cause?: unknown;
      driverException?: unknown;
    };
    if (
      candidate.code === "23505" ||
      candidate.name === "UniqueConstraintViolationException"
    )
      return true;
    current = candidate.cause ?? candidate.driverException;
  }
  return false;
}
