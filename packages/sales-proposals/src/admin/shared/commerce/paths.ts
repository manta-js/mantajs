/** A negotiation owns its own native SDK and cache. Never derive it from a global URL. */
export function negotiationRequestPath(
  path: string,
  negotiationId: string,
  draftId: string,
): string {
  const match = path.match(
    /^\/admin\/(?:b2b\/)?(draft-orders|orders)\/([^/?#]+)(.*)$/,
  );
  if (match) {
    if (decodeURIComponent(match[2]) !== draftId)
      throw new Error("This draft belongs to another negotiation");
    return `/admin/b2b/sales-proposals/${encodeURIComponent(negotiationId)}/native/${match[1]}/${encodeURIComponent(draftId)}${match[3]}`;
  }
  if (/^\/admin\/(?:b2b\/)?draft-orders(?:[?#]|$)/.test(path))
    throw new Error("Create drafts from the native Draft orders page");
  // Core keeps rule-option metadata shared on its native routes.
  if (
    /^\/admin\/promotions\/rule-(?:attribute|value)-options(?=\/|[?#]|$)/.test(
      path,
    )
  )
    return path;
  return path
    .replace(/^\/admin\/customers(?=\/|[?#]|$)/, "/admin/b2b/buyers")
    .replace(/^\/admin\/promotions(?=\/|[?#]|$)/, "/admin/b2b/promotions");
}

export function negotiationScreenPath(
  path: string,
  base: string,
  draftId: string,
): string {
  const native = path.replace(/^\/b2b(?=\/)/, "");
  if (native === "/draft-orders") return base;
  if (native.startsWith(`/draft-orders/${draftId}`))
    return `${base}/draft/${draftId}${native.slice(`/draft-orders/${draftId}`.length)}`;
  return path.replace(
    /^\/(orders|customers|promotions)(?=\/|$)/,
    (_, family: string) => `/b2b/${family === "customers" ? "buyers" : family}`,
  );
}
