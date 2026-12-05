import { AsyncLocalStorage } from "node:async_hooks";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";

/** Financial exclusion of a proposition: a PostgreSQL advisory lock held by a dedicated
 * transaction for the whole callback. The holder's connection carries the exclusion; the
 * lock is released by commit, rollback or the loss of that connection, never by a TTL.
 * Distinct from the service's follow-up lock (`b2b-proposition-followup:*`), which only
 * serializes a write inside its own transaction. */
type Lease = { key: string; trx: any; active: boolean; parent?: Lease };

const leases = new AsyncLocalStorage<Lease>();
const leaseKey = (id: string) => `b2b-proposition-financial:${id}`;

function held(key: string) {
  for (let lease = leases.getStore(); lease; lease = lease.parent)
    if (lease.key === key && lease.active) return lease;
  return null;
}

export function holdsPropositionLease(id: string) {
  return !!held(leaseKey(id));
}

/** Runs `job` under the proposition's exclusion. Reentrant within the same async context.
 * A concurrent holder makes the call fail at once with `proposition_busy`; nothing waits on
 * a connection. The lease ends with the callback: a continuation detached from it (timer,
 * unawaited promise) finds it inactive. */
export async function withPropositionLease<T>(
  scope: MedusaContainer,
  id: string,
  job: () => Promise<T>,
): Promise<T> {
  const key = leaseKey(id);
  if (held(key)) return job();
  const db = scope.resolve<any>(ContainerRegistrationKeys.PG_CONNECTION);
  let done = false;
  let value: T;
  try {
    await db.transaction(async (trx: any) => {
      const result = await trx.raw(
        "select pg_try_advisory_xact_lock(hashtextextended(?, 0)) as acquired",
        [key],
      );
      if (!result.rows?.[0]?.acquired)
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "Another financial operation is running on this proposition",
          "proposition_busy",
        );
      const lease: Lease = {
        key,
        trx,
        active: true,
        parent: leases.getStore(),
      };
      try {
        value = await leases.run(lease, job);
        done = true;
      } finally {
        lease.active = false;
      }
    });
  } catch (error) {
    // The job finished; only the lease transaction's end failed. PostgreSQL drops the
    // advisory lock with the transaction or its connection, so the result stands.
    if (done) return value!;
    throw error;
  }
  return value!;
}

/** Proves the caller still holds the exclusion before a commit read or a compensation:
 * an active lease in this async context, and its connection answering with the lock. A
 * missing lease or a lost connection throws; the caller decides nothing blindly. */
export async function assertPropositionLease(id: string) {
  const lease = held(leaseKey(id));
  if (!lease)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This operation must run under the proposition's financial lease",
      "proposition_lease_required",
    );
  let acquired = false;
  try {
    const result = await lease.trx.raw(
      "select pg_try_advisory_xact_lock(hashtextextended(?, 0)) as acquired",
      [lease.key],
    );
    acquired = !!result.rows?.[0]?.acquired;
  } catch {
    acquired = false;
  }
  if (!acquired || !lease.active)
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "The proposition's financial lease was lost; manual review is required",
      "proposition_lease_lost",
    );
}
