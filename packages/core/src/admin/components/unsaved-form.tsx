import { useCallback, useContext, useEffect, useRef, type MutableRefObject } from "react";
import { usePrompt } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router-dom";

function NavigationGuard({ dirty, busy, bypass, confirm }: {
  dirty: boolean; busy: boolean; bypass: MutableRefObject<boolean>; confirm: () => Promise<boolean>;
}) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    !bypass.current && (dirty || busy) && currentLocation.pathname !== nextLocation.pathname,
  );
  const handling = useRef(false);
  useEffect(() => {
    if (blocker.state !== "blocked") { handling.current = false; return; }
    if (handling.current) return;
    handling.current = true;
    void confirm().then(accepted => {
      if (accepted) blocker.proceed();
      else blocker.reset();
    }).finally(() => { handling.current = false; });
  }, [blocker, confirm]);
  return null;
}
function Guard({ dirty, busy, bypass, confirm }: Parameters<typeof NavigationGuard>[0]) {
  // Embedded editors can also be rendered outside a route, such as a UI preview.
  const router = useContext(UNSAFE_DataRouterContext);
  // Only one modal owns navigation at a time; native MetadataForm has its own blocker.
  return router && (dirty || busy) ? <NavigationGuard dirty={dirty} busy={busy} bypass={bypass} confirm={confirm} /> : null;
}
/** Use the native unsaved-change prompt for Core's business-specific editors. */
export function useUnsavedForm(dirty: boolean, busy = false) {
  const prompt = usePrompt();
  const { t } = useTranslation();
  const bypass = useRef(false);
  const pending = useRef<Promise<boolean> | null>(null);
  useEffect(() => { if (!dirty) bypass.current = false; }, [dirty]);
  const confirmClose = useCallback(async () => {
    if (busy) return false;
    if (bypass.current || !dirty) { bypass.current = true; return true; }
    if (pending.current) return pending.current;
    const result = prompt({
      title: t("general.unsavedChangesTitle"), description: t("general.unsavedChangesDescription"),
      confirmText: t("actions.continue"), cancelText: t("actions.cancel"),
    }).then(accepted => { if (accepted) bypass.current = true; return accepted; }).finally(() => { pending.current = null; });
    pending.current = result;
    return result;
  }, [busy, dirty, prompt, t]);
  return { confirmClose, markSaved: () => { bypass.current = true; }, guard: <Guard dirty={dirty} busy={busy} bypass={bypass} confirm={confirmClose} /> };
}
