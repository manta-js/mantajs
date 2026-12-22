import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { api, type Row } from "../lib/api";
import { buyerActorQuery, buyerProfilesQuery } from "../lib/negotiation-buyer-query";
import { buyerCustomerId, negotiationIdentity, type BuyerProfile } from "../lib/negotiation-identity";

const BuyerProfilesContext = createContext<{ allowed: boolean; blocked: boolean; profiles: BuyerProfile[] }>({ allowed: false, blocked: false, profiles: [] });
export function NegotiationBuyers({ rows, children }: { rows: Row[]; children: ReactNode }) {
  const canRead = usePermissions().hasPermission("customer:read");
  // The host exposes no public useMe hook. Read its public authenticated API,
  // and wait for a fresh actor before allowing any ID-scoped profile cache.
  const actor = useQuery(buyerActorQuery(canRead, api));
  const actorId = !actor.isError && !actor.isFetching ? actor.data?.user?.id : undefined;
  const allowed = canRead && !!actorId;
  const query = useQuery(buyerProfilesQuery(rows, allowed, actorId, api));
  // Native QueryClient owns the cache. Zero gcTime, actor-scoped keys and native
  // logout clearing prevent a bespoke cross-session identity cache. A failed
  // refresh must not display an older successful name, particularly after 403.
  const profiles = allowed && !query.isError && !query.isFetching ? query.data ?? [] : [];
  return <BuyerProfilesContext.Provider value={{ allowed, blocked: query.isError, profiles }}>{children}</BuyerProfilesContext.Provider>;
}
export function useProposalContact(id: unknown) {
  const { allowed, blocked, profiles } = useContext(BuyerProfilesContext);
  return allowed && !blocked && id ? profiles.find(profile => profile.id === id) : undefined;
}
export function NegotiationBuyer({ row }: { row: Row }) {
  const { allowed, blocked, profiles } = useContext(BuyerProfilesContext);
  if (!allowed || blocked) return <>—</>;
  const id = buyerCustomerId(row);
  const identity = negotiationIdentity(row, profiles.find(customer => customer.id === id));
  return <span className="block max-w-36 truncate" title={identity.buyerName}>{identity.buyerName}</span>;
}
