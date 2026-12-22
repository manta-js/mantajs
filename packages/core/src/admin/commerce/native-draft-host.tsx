import { createContext, Fragment, useContext, useSyncExternalStore, type ComponentType, type ReactNode } from "react";

type Host = {
  draftId?: string;
  heading?: ReactNode;
  summaryActions?: ReactNode;
  summaryAfter?: ReactNode;
  mainAfter?: ReactNode;
  sidebarAfter?: ReactNode;
  readOnly?: boolean;
};
const HostContext = createContext<Host | null>(null);

/** Slots in the native draft layout, shared by Core and negotiation facades. */
export function NativeDraftDetailHost({ children, ...host }: Host & { children: ReactNode }) {
  return <HostContext.Provider value={host}>{children}</HostContext.Provider>;
}
export const useNativeDraftHost = () => useContext(HostContext);
export const NativeDraftDetailFrame = Fragment;

type DraftData = { id: string; version?: number; is_draft_order?: boolean };
let FooterAction: ComponentType<{ data: DraftData }> | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => FooterAction;

/** Optional plugins register their native footer contribution when loaded.
 * This slot is independent of movable/hideable detail widgets and DOM layout.
 * The common public module stays external in each generated Admin bundle.
 */
export function registerNativeDraftFooterAction(action: ComponentType<{ data: DraftData }>) {
  if (FooterAction === action) return;
  FooterAction = action;
  for (const listener of listeners) listener();
}
export function NativeDraftFooterActions({ data }: { data: DraftData }) {
  const Action = useSyncExternalStore(subscribe, snapshot, snapshot);
  return Action ? <Action key={`${data.id}:${data.version ?? "unknown"}`} data={data} /> : null;
}
export const useDraftFooterActionRegistered = () => !!useSyncExternalStore(subscribe, snapshot, snapshot);

type CartActionProps = { companyId: string; cartId: string; state: string };
let cartAction: ComponentType<CartActionProps> | null = null;
const cartSnapshot = () => cartAction;

/** An optional draft provider can contribute an action on a company cart. */
export function registerCartDraftAction(action: ComponentType<CartActionProps>) {
  if (cartAction === action) return;
  cartAction = action;
  for (const listener of listeners) listener();
}
export function CartDraftAction(props: CartActionProps) {
  const Action = useSyncExternalStore(subscribe, cartSnapshot, cartSnapshot);
  return Action ? <Action key={props.cartId} {...props} /> : null;
}

type OrderActivity = { title: ReactNode; timestamp: string; children?: ReactNode };
export type OrderActivityProps = {
  orderId: string;
  children: (additional: OrderActivity[], placedAt?: string, placedTotal?: number) => ReactNode;
};
let activityProvider: ComponentType<OrderActivityProps> | null = null;
const activitySnapshot = () => activityProvider;

/** Optional pre-order events share the native chronology, including its collapse policy. */
export function registerOrderActivityProvider(provider: ComponentType<OrderActivityProps>) {
  if (activityProvider === provider) return;
  activityProvider = provider;
  for (const listener of listeners) listener();
}
export function NativeOrderActivityHost(props: OrderActivityProps) {
  const Provider = useSyncExternalStore(subscribe, activitySnapshot, activitySnapshot);
  return Provider ? <Provider key={props.orderId} {...props} /> : <>{props.children([])}</>;
}
