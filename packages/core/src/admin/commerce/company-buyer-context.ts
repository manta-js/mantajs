type Match = { loaderData?: unknown; data?: unknown };
/** Use only the Company already authorized and loaded by this parent route. */
export function companyBuyerName(matches: readonly Match[], companyId?: string) {
  if (!companyId) return undefined;
  for (const match of [...matches].reverse()) {
    const data = (match.loaderData ?? match.data) as { company?: { id?: string; name?: string } } | undefined;
    if (data?.company?.id === companyId && typeof data.company.name === "string")
      return data.company.name.trim() || undefined;
  }
  return undefined;
}
