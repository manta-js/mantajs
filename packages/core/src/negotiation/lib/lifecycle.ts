/** Durable commercial lifecycle. Status describes the current working revision;
 * stage describes the relationship and therefore survives editing a shared offer. */
export type PropositionStage =
  "preparation" | "negotiation" | "ordered" | "closed";
type Row = Record<string, any>;
const terminal = [
  "cancelled",
  "withdrawn",
  "customer_rejected",
  "merchant_rejected",
];
const engagementActions = [
  "published",
  "requested",
  "changes_requested",
  "customer_rejected",
  "merchant_rejected",
  "confirmed",
];
const engagementStartActions = ["published", "requested"];
const validDate = (value: unknown): Date | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value as string);
  return Number.isFinite(date.getTime()) ? date : null;
};
function historyOf(p: Row): Row[] {
  return Array.isArray(p.history) ? p.history : [];
}
function historicallyEngaged(p: Row): boolean {
  return (
    p.origin === "customer" ||
    !!p.published_snapshot ||
    !!p.engaged_at ||
    ["negotiation", "ordered"].includes(p.stage) ||
    [
      "requested",
      "published",
      "changes_requested",
      "confirmed",
      "customer_rejected",
      "merchant_rejected",
    ].includes(p.status) ||
    historyOf(p).some((h) => engagementActions.includes(h?.action))
  );
}
/** Historical inference never uses updated_at or now: an unknown first engagement stays null. */
export function lifecycleOf(p: Row): {
  stage: PropositionStage;
  engaged_at: Date | null;
} {
  const dated = historyOf(p)
    .filter((h) => engagementStartActions.includes(h?.action))
    .map((h) => validDate(h.created_at ?? h.at))
    .filter((d): d is Date => !!d)
    .sort((a, b) => a.getTime() - b.getTime());
  const engaged_at = validDate(p.engaged_at) ?? dated[0] ?? null;
  const stage: PropositionStage =
    p.status === "confirmed" || p.stage === "ordered"
      ? "ordered"
      : terminal.includes(p.status)
        ? "closed"
        : historicallyEngaged(p)
          ? "negotiation"
          : "preparation";
  return { stage, engaged_at };
}
/** Server-only derivation; callers must reject stage/engaged_at in user-supplied updates.
 * now represents availability/request creation, never an email delivery timestamp. */
export function lifecyclePatch(
  previous: Row | null,
  next: Row,
  options: { now?: Date; fact?: string | null } = {},
) {
  const before = previous ? lifecycleOf(previous) : null;
  const known = lifecycleOf(next);
  const engaging =
    options.fact === "published" ||
    options.fact === "requested" ||
    (!previous &&
      (next.origin === "customer" ||
        ["requested", "published"].includes(next.status)));
  const engaged_at =
    before?.engaged_at ??
    known.engaged_at ??
    (engaging && (!previous || !historicallyEngaged(previous))
      ? (options.now ?? new Date())
      : null);
  const sticky =
    before?.stage === "negotiation" ||
    (before?.stage === "closed" && historicallyEngaged(previous!));
  const stage: PropositionStage =
    before?.stage === "ordered"
      ? "ordered"
      : known.stage === "preparation" && (sticky || engaging)
        ? "negotiation"
        : known.stage;
  return { stage, engaged_at };
}
/** Customer requests and previously shared offers remain accessible while a revision is prepared. */
export function isStoreVisible(p: Row): boolean {
  return (
    lifecycleOf(p).stage !== "preparation" &&
    (p.origin === "customer" ||
      !!p.published_snapshot ||
      p.status === "confirmed")
  );
}
/** Explicit safe projection: no working snapshot, private follow-up or merchant metadata. */
export function lifecycleView(p: Row) {
  const lifecycle = lifecycleOf(p);
  return {
    stage: lifecycle.stage,
    engaged_at: lifecycle.engaged_at?.toISOString() ?? null,
    revision_in_progress:
      lifecycle.stage === "negotiation" && p.status === "draft",
  };
}
