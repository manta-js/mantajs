import type { Row } from "./api";

// A revision protects writes, including internal edits. Only published offers
// have a customer-facing version. Keep the two identifiers separate.
export function publishedVersions(history: Row[] = []) {
  const versions = new Map<number, number>();
  for (const event of history ?? []) {
    if (event.action === "published" && !versions.has(event.revision))
      versions.set(event.revision, versions.size + 1);
  }
  return versions;
}

export function proposalHistory(proposal: Row) {
  const history: Row[] = proposal.history ?? [];
  const initial = history.find(e => ["created", "transferred", "requested"].includes(e.action));
  const buyer = proposal.origin === "customer" || (!proposal.origin && initial?.actor_type === "customer");
  const intent = proposal.intent ?? initial?.intent;
  const origin = !buyer ? "merchantOrigin" : intent === "assistance"
    ? "assistanceOrigin" : intent === "quote" ? "quoteOrigin" : "buyerOrigin";
  // Legacy stand-alone notes remain in the read API. Never attribute them
  // to a published offer based only on their internal revision number.
  const versions = publishedVersions(history);
  function canOpen(entry: Row, currentVersion = versions.size) {
    if (!entry.snapshot?.items?.length || !Array.isArray(entry.snapshot.items)) return false;
    if (entry === initial && entry.action === "transferred") return true;
    const number = versions.get(entry.revision);
    return entry.action === "published" && number !== undefined && number < currentVersion;
  }
  return { history: history.filter(e => e.action !== "editing"), initial, origin, versions, canOpen };
}
