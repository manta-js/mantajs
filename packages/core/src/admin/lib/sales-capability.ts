/** Cache only an absent optional route, never an actor's context, data or error. */
export function createSalesCapabilityProbe(now: () => number = Date.now, absentTtlMs = 60_000) {
  let absentUntil = 0;
  let pending: Promise<boolean> | undefined;
  return (probe: () => Promise<unknown>): Promise<boolean> => {
    if (now() < absentUntil) return Promise.resolve(false);
    if (pending) return pending;
    pending = Promise.resolve().then(probe).then(
      () => true,
      cause => {
        if (cause?.status === 404 || cause?.statusCode === 404) {
          absentUntil = now() + absentTtlMs;
          return false;
        }
        // Authentication, authorization and service failures are local to the
        // caller. They must neither masquerade as an absent plugin nor cache.
        return true;
      },
    ).finally(() => { pending = undefined; });
    return pending;
  };
}
export const probeSalesCapability = createSalesCapabilityProbe();
