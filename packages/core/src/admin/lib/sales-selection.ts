export type PortfolioContext = {
  restricted: boolean;
  profile: null | { active: boolean };
};
/** Navigation preference only. The API independently enforces the current portfolio. */
export function resolvePortfolioSelection(
  context: PortfolioContext | null,
  params: URLSearchParams,
  remembered = "",
) {
  if (!context) return "all";
  if (context.restricted) return "mine";
  const user = params.get("sales_representative_id");
  if (user) return `user:${user}`;
  if (params.get("unassigned") === "true") return "unassigned";
  const explicit = params.get("portfolio");
  if (explicit === "mine" || explicit === "all") return explicit;
  if (
    remembered === "mine" ||
    remembered === "all" ||
    remembered === "unassigned" ||
    remembered.startsWith("user:")
  )
    return remembered;
  return context.profile?.active ? "mine" : "all";
}
export function portfolioQuery(
  context: PortfolioContext | null,
  selected: string,
): Record<string, string> {
  if (!context) return {};
  if (context.restricted || selected === "mine") return { portfolio: "mine" };
  if (selected.startsWith("user:"))
    return { sales_representative_id: selected.slice(5) };
  if (selected === "unassigned") return { unassigned: "true" };
  return { portfolio: "all" };
}
