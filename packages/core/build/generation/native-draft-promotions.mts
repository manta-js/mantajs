import { createHash } from "node:crypto";

/** Local to one mounted draft's promotion editor; never shared by UI spaces. */
export function createDraftPromotionQueue(draftId: string) {
  let tail = Promise.resolve(),
    failure = 0,
    lifecycle = 0,
    active = true;
  let saving: Promise<unknown> | undefined;
  function check(id: string) {
    if (!id || id !== draftId)
      throw Error("Promotion belongs to another draft");
    if (!active) throw Error("Promotion editor is no longer mounted");
  }
  function enqueue(id: string, write: (assertCurrent: () => void) => unknown | Promise<unknown>) {
    try {
      check(id);
    } catch (error) {
      return Promise.reject(error);
    }
    const capturedFailure = failure,
      capturedLifecycle = lifecycle;
    const assertCurrent = () => {
      check(id);
      if (capturedLifecycle !== lifecycle)
        throw Error("Promotion editor changed before saving completed");
    };
    const result = tail.then(async () => {
      assertCurrent();
      if (failure !== capturedFailure)
        throw Error(
          "An earlier promotion change failed. Review it before saving again.",
        );
      try {
        return await write(assertCurrent);
      } catch (error) {
        failure++;
        throw error;
      }
    });
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  return {
    get active() {
      return active;
    },
    activate() {
      active = true;
    },
    dispose() {
      active = false;
      lifecycle++;
    },
    change(id: string, write: (assertCurrent: () => void) => unknown | Promise<unknown>) {
      try {
        check(id);
      } catch (error) {
        return Promise.reject(error);
      }
      if (saving)
        return Promise.reject(Error("Wait for the promotion save to finish."));
      return enqueue(id, write);
    },
    save(id: string, finalize: (assertCurrent: () => void) => unknown | Promise<unknown>) {
      try {
        check(id);
      } catch (error) {
        return Promise.reject(error);
      }
      if (saving) return saving;
      saving = enqueue(id, finalize).finally(() => {
        saving = undefined;
      });
      return saving;
    },
  };
}

export function adaptNativeDraftPromotions(source: string) {
  if (!source.startsWith("// Adapted from @medusajs/draft-order 2.23.1 (MIT),"))
    throw Error("Native draft version changed; review promotion finalization");
  const start = source.indexOf("var PromotionForm = ({ preview }) => {");
  const middle = source.indexOf("var PromotionItem =", start);
  const end = source.indexOf("function getDisplayValue(", middle);
  const form = source.slice(start, middle),
    item = source.slice(middle, end);
  if (
    start < 0 ||
    middle < start ||
    end < middle ||
    createHash("sha256").update(form).digest("hex") !==
      "f74957c2edc3e9763706d1bb66dc71a50eb8dccdce2db53ef5bf4e7b725d351f" ||
    createHash("sha256").update(item).digest("hex") !==
      "a1f57b76545e38ad03dd564c3c320075c59007a9cec0e6cfbc950ced520f7672"
  )
    throw Error("Native promotion forms changed; review draft finalization");
  let adapted = form
    .replace(
      "const { sdk, scope } = useCommerceSpace();",
      `const { sdk, scope } = useCommerceSpace();
  const promotionChanges = useMemo(() => createDraftPromotionQueue(preview.id), [preview.id]);
  React.useLayoutEffect(() => { promotionChanges.activate(); return () => promotionChanges.dispose(); }, [promotionChanges]);`,
    )
    .replace(
      "useOrderEditRequest(preview.id)",
      "useDraftOrderRequestEdit(preview.id)",
    );
  const addStart = adapted.indexOf("\tconst add = async (value) => {"),
    addEnd = adapted.indexOf(
      "\tconst { mutateAsync: confirmOrderEdit }",
      addStart,
    );
  adapted =
    adapted.slice(0, addStart) +
    `
  const add = async (value) => {
    if (!value) return;
    try { await promotionChanges.change(preview.id, () => addPromotions({ promo_codes: [value] })); }
    catch (error) { if (promotionChanges.active) toast.error(error.message); }
    finally { if (promotionChanges.active) { comboboxData.onSearchValueChange(""); setComboboxValue(""); } }
  };
` +
    adapted.slice(addEnd);
  const submitStart = adapted.indexOf("\tconst onSubmit = async () => {"),
    submitEnd = adapted.indexOf("\tif (isError) throw error;", submitStart);
  adapted =
    adapted.slice(0, submitStart) +
    `
  const onSubmit = async () => {
    setIsSubmitting(true);
    try {
      await promotionChanges.save(preview.id, async (assertCurrent) => {
        await requestOrderEdit(void 0);
        assertCurrent();
        await confirmOrderEdit(void 0);
        assertCurrent();
        handleSuccess();
      });
    } catch (error) { if (promotionChanges.active) toast.error(error.message); }
    finally { if (promotionChanges.active) setIsSubmitting(false); }
  };
` +
    adapted.slice(submitEnd);
  adapted = adapted
    .replace(
      "disabled: comboboxData.disabled || isAddingPromotions,",
      "disabled: comboboxData.disabled || isAddingPromotions || isSubmitting,",
    )
    .replace(
      "isLoading: isPending\n",
      "isLoading: isPending || isSubmitting,\n            runChange: promotionChanges.change\n",
    );
  let adaptedItem = item.replace(
    "var PromotionItem = ({ promotion, orderId, isLoading }) => {",
    "var PromotionItem = ({ promotion, orderId, isLoading, runChange }) => {",
  );
  const removeStart = adaptedItem.indexOf("\tconst onRemove = async () => {"),
    removeEnd = adaptedItem.indexOf("\tconst displayValue =", removeStart);
  adaptedItem =
    adaptedItem.slice(0, removeStart) +
    `
  const onRemove = async () => {
    try { await runChange(orderId, () => removePromotions({ promo_codes: [promotion.code] })); }
    catch (error) { toast.error(error.message); }
  };
` +
    adaptedItem.slice(removeEnd);
  return (
    source.slice(0, start) +
    `const createDraftPromotionQueue = ${createDraftPromotionQueue.toString()};\n` +
    adapted +
    adaptedItem +
    source.slice(end)
  );
}
