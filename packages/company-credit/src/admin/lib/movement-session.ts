import { creditStatus } from "./request-status";
export type MovementDraft = { type: string; amount: number; description: string };
export type MovementRequest = MovementDraft & { expected_balance: number; idempotency_key: string };
type Snapshot = { account: { id: string; balance: number } };
export type MovementPhase = "ready" | "submitting" | "conflict" | "reloading" | "uncertain" | "done" | "inactive";
/** UI operation identity only. Native ledger locking and receipts remain authoritative. */
export function createMovementSession<S extends Snapshot>(options: {
  accountId: string; load: () => Promise<S>; write: (body: MovementRequest) => Promise<unknown>; key: () => string;
}) {
  let phase: MovementPhase = "ready", active = true, epoch = 0;
  let snapshot: S | null = null, prepared: MovementRequest | null = null, operationKey: string | null = null;
  const current = (generation: number) => active && epoch === generation;
  function validate(value: S) {
    if (value.account.id !== options.accountId || !Number.isFinite(Number(value.account.balance))) throw new Error("Credit account response does not match the current account");
    return value;
  }
  return {
    get phase() { return phase; },
    get busy() { return phase === "submitting" || phase === "reloading"; },
    get pendingDraft(): MovementDraft | null { return prepared ? { type: prepared.type, amount: prepared.amount, description: prepared.description } : null; },
    activate() { if (!active) { active = true; epoch++; phase = prepared ? "uncertain" : "ready"; } },
    dispose() { active = false; epoch++; phase = "inactive"; },
    seed(value: S) { if (active && phase !== "submitting" && phase !== "reloading") snapshot = validate(value); },
    begin() {
      if (phase === "done") { phase = "ready"; prepared = null; operationKey = null; }
      return prepared ? this.pendingDraft : null;
    },
    async submit(draft: MovementDraft): Promise<"submitted" | "blocked" | "stale"> {
      if (!active || !snapshot || ["submitting", "reloading", "conflict", "done"].includes(phase)) return "blocked";
      if (phase === "uncertain") {
        if (!prepared || draft.type !== prepared.type || draft.amount !== prepared.amount || draft.description !== prepared.description) throw new Error("Resolve the pending credit movement before changing its values");
      } else {
        operationKey ??= options.key();
        prepared = { ...draft, expected_balance: Number(snapshot.account.balance), idempotency_key: operationKey };
      }
      const generation = epoch, request = { ...prepared! };
      phase = "submitting";
      try {
        await options.write(request);
        if (!current(generation)) return "stale";
        phase = "done"; prepared = null; operationKey = null;
        return "submitted";
      } catch (error) {
        if (!current(generation)) return "stale";
        const status = creditStatus(error);
        phase = status === 409 ? "conflict" : status !== undefined && status >= 400 && status < 500 ? "ready" : "uncertain";
        throw error;
      }
    },
    async reload(): Promise<S | null> {
      if (!active || phase !== "conflict") return null;
      const generation = epoch;
      phase = "reloading";
      try {
        const fresh = await options.load();
        if (!current(generation)) return null;
        snapshot = validate(fresh);
        // Only a known refused 409 authorizes a fresh operation identity.
        operationKey = options.key(); prepared = null; phase = "ready";
        return snapshot;
      } catch (error) {
        if (!current(generation)) return null;
        phase = "conflict";
        throw error;
      }
    },
  };
}
