import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  createDraftItemEditors,
  type DraftItemEditors,
} from "./draft-item-editors";
const Context = createContext<{
  draftId: string;
  registry: DraftItemEditors;
} | null>(null);

export function DraftItemEditorsProvider({
  draftId,
  children,
}: {
  draftId: string;
  children: ReactNode;
}) {
  const registry = useMemo(() => createDraftItemEditors(draftId), [draftId]);
  useLayoutEffect(() => {
    registry.activate();
    return () => registry.dispose();
  }, [registry]);
  const value = useMemo(() => ({ draftId, registry }), [draftId, registry]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useBoundDraftItemEditors(draftId: string) {
  const context = useContext(Context);
  if (!context || context.draftId !== draftId)
    throw new Error("Item editor requires its own draft context");
  return context.registry;
}
type NativeForm<T> = {
  trigger: (
    name?: undefined,
    options?: { shouldFocus: boolean },
  ) => Promise<boolean>;
  handleSubmit: (
    submit: (values: T) => Promise<void>,
    invalid: () => void,
  ) => () => Promise<void>;
};
export function useDraftItemEditor<T>(
  draftId: string,
  lineId: string,
  editing: boolean,
  form: NativeForm<T>,
  submit: (values: T) => Promise<void>,
) {
  const registry = useBoundDraftItemEditors(draftId);
  const latest = useRef({ form, submit });
  latest.current = { form, submit };
  useEffect(() => {
    if (!editing) return;
    let mounted = true;
    const unregister = registry.register(draftId, lineId, {
      validate: () =>
        latest.current.form.trigger(undefined, { shouldFocus: true }),
      // Re-focus after the fieldset is unlocked. Disabled fields cannot take
      // focus during the validation pass itself.
      focusInvalid: () => {
        requestAnimationFrame(() => {
          if (mounted)
            void latest.current.form.trigger(undefined, { shouldFocus: true });
        });
      },
      commit: () =>
        latest.current.form.handleSubmit(
          (values) => latest.current.submit(values),
          () => {
            throw new Error("Review invalid item fields before saving.");
          },
        )(),
    });
    return () => {
      mounted = false;
      unregister();
    };
  }, [registry, draftId, lineId, editing]);
  return useSyncExternalStore(
    registry.subscribe,
    () => registry.saving,
    () => false,
  );
}
