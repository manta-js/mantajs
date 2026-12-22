import { Link } from "react-router-dom";
import { proposalHistory } from "../lib/proposal-history";
import { Button, Skeleton, Text } from "@medusajs/ui";
import { lazy, Suspense, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { api, label, useResource, type Row } from "../lib/api";

const Timeline = lazy(async () => ({
  default: (await import("../commerce/screens.js")).NativeProposalActivity,
}));

// Admin detail already includes the full conversation, across all revisions.
// Only the two supplementary streams need offset pagination.
async function loadPages(path: string, field: "entries" | "notes") {
  const rows = new Map<string, Row>();
  let total = Infinity;
  for (let offset = 0; offset < total;) {
    const page = await api(path + "?limit=100&offset=" + offset);
    const batch: Row[] = page[field];
    total = Math.min(total, page.count);
    if (!Array.isArray(batch) || !Number.isSafeInteger(total) || (!batch.length && offset < total))
      throw new Error("Incomplete activity page");
    for (const row of batch) rows.set(row.id, row);
    offset += batch.length;
  }
  return { rows: [...rows.values()] };
}
const loadJournal = (path: string) => loadPages(path, "entries");
const loadNotes = (path: string) => loadPages(path, "notes");

type Event = {
  id: string;
  timestamp: string;
  title: ReactNode;
  children?: ReactNode;
};

export function ProposalActivity({ p, path, refreshVersion, onRevision, currentVersion, children }: {
  p: Row;
  path: string;
  refreshVersion: number;
  onRevision: (entry: Row) => void;
  currentVersion?: number;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const notes = useResource(path + "/notes", refreshVersion, loadNotes);
  const journal = useResource(path + "/follow-up/journal", refreshVersion, loadJournal);
  const {history, initial, origin, versions, canOpen} = proposalHistory(p);
  const events: Event[] = [];
  const body = (value?: string) => value && (
    <Text size="small" leading="compact" className="whitespace-pre-wrap text-ui-fg-subtle [overflow-wrap:anywhere]">{value}</Text>
  );
  for (const [index, entry] of history.entries()) {
    const created = entry === initial;
    const name = created ? t("b2b.negotiations.events.created", "Proposal created")
      : t("b2b.negotiations.events." + entry.action,
          t("b2b.negotiations.statuses." + entry.action, label(entry.action)));
    const published = entry.action === "published";
    const number = versions.get(entry.revision);
    const revision = number ? t("b2b.negotiations.version", "Version") + " " + number : "";
    const title = published && revision ? name + " · " + revision : name;
    const open = canOpen(entry, currentVersion);
    const link = (text: string) => (
      <button type="button" className="text-start text-ui-fg-base underline underline-offset-2"
        onClick={() => onRevision(entry)}>{text}</button>
    );
    events.push({
      id: "history-" + index,
      timestamp: entry.created_at,
      title: entry.action === "confirmed" && p.order_id ? (
        <Link
          className="text-ui-fg-base underline underline-offset-2"
          to={`/b2b/orders/${encodeURIComponent(p.order_id)}`}
        >
          {title}
        </Link>
      ) : published && open ? link(title) : title,
      children: <>
        {created && body(t("b2b.negotiations.events." + origin))}
        {created && open && (
          <Text size="small" leading="compact">
            {link(t("b2b.negotiations.events.originalCart", "Original cart"))}
          </Text>
        )}
        {!created && !published && entry.action !== "editing" && body(revision)}
        {body(entry.message || entry.reason)}
        {entry.justification && body(t("b2b.negotiations.events.privateNote", "Private note") + " · " + entry.justification)}
      </>,
    });
  }

  for (const note of notes.data?.rows ?? []) {
    events.push({
      id: "note-" + note.id,
      timestamp: note.created_at,
      title: t("b2b.negotiations.events.privateNote", "Private note"),
      children: body(note.text),
    });
  }
  for (const entry of journal.data?.rows ?? []) {
    // All other facts mirror lifecycle events, buyer/merchant messages or notes.
    if (entry.kind !== "change" && entry.kind !== "expiry") continue;
    const action = entry.to_state?.action;
    events.push({
      id: "journal-" + entry.id,
      timestamp: entry.created_at,
      title: entry.kind === "expiry"
        ? t("b2b.negotiations.statuses.expired", "Expired")
        : t("b2b.negotiations.events.followUpChanged", "Follow-up updated"),
      children: action && body(t("b2b.negotiations.values." + action, label(action))),
    });
  }
  // Reverse before stable sort so equal timestamps within a thread show the newest first.
  events.reverse().sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  return (
    <Suspense fallback={<Skeleton className="h-48 w-full" />}>
      <Timeline activities={events}>
        {children}
        {(notes.loading || journal.loading) && <Skeleton className="h-4 w-24" />}
        {(notes.error || journal.error) && (
          <Text size="small" role="alert">
            {t("b2b.negotiations.events.loadFailed", "Could not load proposal history.")}
            <Button size="small" variant="transparent" onClick={() => {
              if (notes.error) notes.refresh();
              if (journal.error) journal.refresh();
            }}>{t("b2b.negotiations.copy.retry", "Retry")}</Button>
          </Text>
        )}
      </Timeline>
    </Suspense>
  );
}
