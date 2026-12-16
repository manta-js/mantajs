import { buyerCustomerId, buyerName, inlineBuyerProfile, type BuyerProfile, type Negotiation } from "./negotiation-identity";
export type BuyerFetcher = (path: string) => Promise<{ customers?: BuyerProfile[] }>;

export function unresolvedBuyerIds(rows: Negotiation[]) {
  return [...new Set(rows.filter(row => !buyerName(inlineBuyerProfile(row))).map(buyerCustomerId).filter((id): id is string => !!id))].sort();
}

export function buyerProfilesQuery(rows: Negotiation[], canRead: boolean, actorId: string | undefined, fetcher: BuyerFetcher) {
  const ids = unresolvedBuyerIds(rows);
  const enabled = canRead && !!actorId && ids.length > 0;
  const params = new URLSearchParams({ fields: "id,first_name,last_name,email", limit: String(ids.length), offset: "0" });
  for (const id of ids) params.append("id[]", id);
  return {
    queryKey: ["manta", "negotiation-buyers", actorId ?? null, ids],
    enabled,
    retry: false as const,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: "always" as const,
    queryFn: async () => {
      if (!enabled) return [];
      // One scoped native read for the visible page. Errors, including 403, propagate.
      const response = await fetcher(`/admin/b2b/buyers?${params}`);
      return (response.customers ?? []).filter(customer => !!customer.id && ids.includes(customer.id));
    },
  };
}

export type BuyerActorFetcher = (path: string) => Promise<{ user?: { id?: string } }>;
export function buyerActorQuery(canRead: boolean, fetcher: BuyerActorFetcher) {
  return {
    queryKey: ["manta", "negotiation-buyer-actor"],
    enabled: canRead,
    retry: false as const,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: "always" as const,
    queryFn: async () => canRead ? fetcher("/admin/users/me?fields=id") : null,
  };
}
