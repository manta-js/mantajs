export function resolvePurchaseMode(
  profile: { private: boolean; automatic: boolean },
  companies: { id: string; approved: boolean }[],
  selected: string | null,
): string {
  const eligible = companies.filter((c) => c.approved);
  if (profile.automatic && companies.length) {
    if (selected && eligible.some((c) => c.id === selected)) return selected;
    return eligible.length === 1
      ? eligible[0].id
      : eligible.length
        ? "choose"
        : "blocked";
  }
  if (profile.private) {
    if (selected && eligible.some((c) => c.id === selected)) return selected;
    return eligible.length ? "choose" : "blocked";
  }
  return selected && eligible.some((c) => c.id === selected)
    ? selected
    : "personal";
}
