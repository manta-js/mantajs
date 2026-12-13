import { asValue } from "@medusajs/framework/awilix";
import { AsyncLocalStorage } from "node:async_hooks";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  ModulesSdkUtils,
} from "@medusajs/framework/utils";

const financialConnectionKey = "b2b_proposition_financial_connection";
type LeaseConnection = { transaction<T>(job: (trx: any) => Promise<T>): Promise<T>; close?: () => Promise<void> };
/** Native connection factory with the public application database configuration.
 * This small pool is exclusively for advisory leases, never for business queries. */
export function initializePropositionLeaseConnection(scope: MedusaContainer): LeaseConnection {
 const registered = scope.resolve<LeaseConnection | undefined>(financialConnectionKey, { allowUnregistered: true }); if (registered) return registered;
 const engine = scope.resolve<any>("b2b_proposition_management");
 const existing = engine.financialLease?.manager; if (existing) { scope.register(financialConnectionKey, asValue(existing)); return existing; }
 if (!engine.financialLease) throw new MedusaError(MedusaError.Types.INVALID_DATA, "The native negotiation module must own its financial lease lifecycle");
 const { projectConfig } = scope.resolve<any>(ContainerRegistrationKeys.CONFIG_MODULE);
 if (typeof projectConfig?.databaseUrl !== "string") throw new MedusaError(MedusaError.Types.INVALID_DATA, "Negotiation financial leases require the native application database configuration");
 const clientUrl = projectConfig.databaseUrl.replace(/(\?|&)ssl_mode=[^&]*(&|$)/gi, (_: string, prefix: string, suffix: string) => prefix === "?" && suffix === "&" ? "?" : prefix === "&" ? suffix : "");
 const { pool: _workPool, ...driverOptions } = projectConfig.databaseDriverOptions ?? {};
 const database = ModulesSdkUtils.createPgConnection({ clientUrl, schema: projectConfig.databaseSchema || "public", driverOptions, pool: { min: 0, max: 4 } });
 let active = 0, closing = false; let closed: Promise<void> | undefined; const drains = new Set<() => void>();
 const connection: LeaseConnection = {
  async transaction<T>(job: (trx: any) => Promise<T>): Promise<T> {
   // Admission is synchronous and precedes opening/acquiring a connection.
   if (closing || active >= 4) throw new MedusaError(MedusaError.Types.CONFLICT, "Financial lease capacity is busy; retry this negotiation", "proposition_busy");
   active++;
   try { return await database.transaction(job); }
   finally { active--; if (!active) for (const resolve of drains) resolve(); }
  },
  close() { return closed ??= (async () => { closing = true; if (active) await new Promise<void>(resolve => drains.add(resolve)); await database.destroy(); })(); },
 };
 engine.financialLease.manager = connection; scope.register(financialConnectionKey, asValue(connection)); return connection;
}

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
  const parent = leases.getStore();
  // Nested resource keys retain the same transaction, connection and admission slot.
  // PostgreSQL releases their locks together when the outer operation completes.
  if (parent?.active) {
    const result = await parent.trx.raw("select pg_try_advisory_xact_lock(hashtextextended(?, 0)) as acquired", [key]);
    if (!result.rows?.[0]?.acquired) throw new MedusaError(MedusaError.Types.CONFLICT, "Another financial operation is running on this proposition", "proposition_busy");
    const nested: Lease = { key, trx: parent.trx, active: true, parent };
    try { return await leases.run(nested, job); } finally { nested.active = false; }
  }
  const db = initializePropositionLeaseConnection(scope);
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
