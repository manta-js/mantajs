export type DraftItemEditor = {
  validate: () => Promise<boolean>;
  commit: () => Promise<void>;
  focusInvalid?: () => void;
};

/** One registry per mounted ItemsForm. Draft identity is checked on every entry point. */
export function createDraftItemEditors(draftId: string) {
  const entries = new Map<string, DraftItemEditor>();
  const listeners = new Set<() => void>();
  let pending: Promise<void> | undefined;
  let active = true;
  let generation = 0;
  const notify = () => listeners.forEach((listener) => listener());
  function assertDraft(id: string) {
    if (!id || id !== draftId)
      throw new Error("Item editor belongs to another draft");
    if (!active) throw new Error("Item editor is no longer mounted");
  }
  return {
    get saving() {
      return !!pending;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    activate() {
      active = true;
    },
    dispose() {
      active = false;
      generation++;
      entries.clear();
    },
    register(id: string, lineId: string, editor: DraftItemEditor) {
      assertDraft(id);
      if (!lineId) throw new Error("An item identity is required");
      entries.set(lineId, editor);
      return () => {
        if (entries.get(lineId) === editor) entries.delete(lineId);
      };
    },
    save(id: string, finalize: () => Promise<void>): Promise<void> {
      try {
        assertDraft(id);
      } catch (error) {
        return Promise.reject(error);
      }
      if (pending) return pending;
      const currentGeneration = generation;
      const assertCurrent = () => {
        assertDraft(id);
        if (generation !== currentGeneration)
          throw new Error("Item editor changed before saving completed");
      };
      let firstInvalid: DraftItemEditor | undefined;
      pending = Promise.resolve()
        .then(async () => {
          assertCurrent();
          const snapshot = [...entries.entries()];
          let valid = true;
          for (const [, editor] of snapshot) {
            if (!(await editor.validate())) {
              valid = false;
              firstInvalid ??= editor;
            }
            assertCurrent();
          }
          if (!valid)
            throw new Error("Review invalid item fields before saving.");
          for (const [lineId, editor] of snapshot) {
            assertCurrent();
            if (entries.get(lineId) !== editor)
              throw new Error("An item editor changed. Save again.");
            await editor.commit();
            assertCurrent();
          }
          const captured = new Set(snapshot.map(([, editor]) => editor));
          if ([...entries.values()].some((editor) => !captured.has(editor)))
            throw new Error("An item editor changed. Save again.");
          assertCurrent();
          await finalize();
        })
        .finally(() => {
          pending = undefined;
          notify();
          if (active && generation === currentGeneration)
            firstInvalid?.focusInvalid?.();
        });
      notify();
      return pending;
    },
  };
}
export type DraftItemEditors = ReturnType<typeof createDraftItemEditors>;
