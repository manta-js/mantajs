import { createContext, Fragment, useContext, useSyncExternalStore, type ComponentType, type ReactNode } from "react";

type Host = {
  draftId?: string;
  heading?: ReactNode;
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
let HeaderAction: ComponentType<{ data: DraftData }> | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => HeaderAction;

/** Optional plugins register their native header contribution when loaded.
 * This slot is independent of movable/hideable detail widgets and DOM layout.
 * The common public module stays external in each generated Admin bundle.
 */
export function registerNativeDraftHeaderAction(action: ComponentType<{ data: DraftData }>) {
  if (HeaderAction === action) return;
  HeaderAction = action;
  for (const listener of listeners) listener();
}
export function NativeDraftHeaderActions({ data }: { data: DraftData }) {
  const Action = useSyncExternalStore(subscribe, snapshot, snapshot);
  return Action ? <Action key={`${data.id}:${data.version ?? "unknown"}`} data={data} /> : null;
}
export const useDraftHeaderActionRegistered = () => !!useSyncExternalStore(subscribe, snapshot, snapshot);
