/** In-memory stand-in for the knex PG_CONNECTION, limited to what the lease uses:
 * one connection per transaction, transaction-scoped advisory locks shared across
 * connections, released at commit or rollback. `lose()` simulates a broken connection;
 * `failCommit` makes the commit fail after the callback resolved. */
export function fakePg() {
  const locks = new Map<string, number>();
  const pg = {
    transactions: 0,
    failCommit: false,
    open: [] as any[],
    lose() {
      for (const trx of pg.open) trx.lost = true;
    },
    held: (key: string) => locks.has(key),
    async transaction(cb: (trx: any) => Promise<unknown>) {
      const id = ++pg.transactions;
      const trx: any = {
        id,
        lost: false,
        async raw(sql: string, [key]: [string]) {
          if (trx.lost) throw new Error("Connection terminated unexpectedly");
          if (!sql.includes("pg_try_advisory_xact_lock")) throw new Error(`unexpected sql ${sql}`);
          const owner = locks.get(key);
          if (owner !== undefined && owner !== id) return { rows: [{ acquired: false }] };
          locks.set(key, id);
          return { rows: [{ acquired: true }] };
        },
      };
      pg.open.push(trx);
      const release = () => {
        for (const [key, owner] of locks) if (owner === id) locks.delete(key);
        pg.open = pg.open.filter((t) => t !== trx);
      };
      try {
        const value = await cb(trx);
        if (pg.failCommit || trx.lost) throw new Error("commit failed");
        return value;
      } finally {
        release();
      }
    },
  };
  return pg;
}
