import { protectedCopy } from "../extensions/registry";

/** Medusa resolves workflow proxies into fresh mutable objects. Protect the
 * callback boundary too, including when a persisted execution is restored. */
export function protectedValidationHook<T extends (...args: any[]) => unknown>(
  register: T,
): T {
  return ((invoke: (...args: any[]) => unknown, compensate?: (...args: any[]) => unknown) =>
    register(
      (input: unknown, context: unknown) => invoke(protectedCopy(input), context),
      compensate,
    )) as T;
}
