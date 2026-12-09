import { createHash } from "node:crypto";
const rules = [
  [
    "var ItemsForm = ({ preview, currencyCode }) => {",
    "var Item = ({ item, preview, currencyCode }) => {",
    "f702b2772be250877d05bbc40ec9bf2ec2821abbbe920d005d260b6acda0194c",
  ],
  [
    "var VariantItem = ({ item, preview, currencyCode }) => {",
    "var variantItemSchema =",
    "aab74ee77612507c93da93bb5559088ed69da1bb937109bf3924f6f1f81fd255",
  ],
  [
    "var CustomItem = ({ item, preview, currencyCode }) => {",
    "var StackedModalTrigger$1 =",
    "8634067341a5f59473c8a63ff3ebd295fe2411977e6fa1d11e14542325dbc2f0",
  ],
];
export function adaptNativeDraftItemsSave(source: string, contextModule: string) {
  if (!source.startsWith("// Adapted from @medusajs/draft-order 2.23.1 (MIT),"))
    throw new Error("Native draft version changed; review global item saving");
  const sections = rules.map(([startToken, endToken, expected], index) => {
    const start = source.indexOf(startToken),
      end = source.indexOf(endToken, start);
    const body = source.slice(start, end);
    if (
      start < 0 ||
      end < start ||
      createHash("sha256").update(body).digest("hex") !== expected
    )
      throw new Error(
        "Native draft item forms changed; review global item saving",
      );
    let adapted;
    if (index === 0) {
      const submitStart = body.indexOf("\tconst onSubmit = async () => {"),
        submitEnd = body.indexOf("\tconst onKeyDown =", submitStart);
      const nativeBody = body
        .slice(submitStart, submitEnd)
        .replace(/^\tconst onSubmit = async \(\) => \{\n/, "")
        .replace(/\t\};\n$/, "")
        .replace("\t\tsetIsSubmitting(true);\n", "")
        .replace(
          "toast.error(`Failed to request order edit: ${e.message}`);",
          "// The global submit catch owns this error.",
        )
        .replace(
          "toast.error(`Failed to confirm order edit: ${e.message}`);",
          "// The global submit catch owns this error.",
        );
      adapted =
        body.slice(0, submitStart) +
        `\tconst onSubmit = async () => {
    setIsSubmitting(true);
    try {
      await editors.save(preview.id, async () => {
${nativeBody}
      });
    } catch (error) {
      toast.error(error?.message || "Failed to save edited items");
    } finally { setIsSubmitting(false); }
  };
` +
        body.slice(submitEnd);
      // The preview is authoritative; open inputs are applied by the global Save.
      // Explain the displayed amount rather than inventing client-side totals.
      adapted = adapted.replace(
        'children: "Subtotal"',
        'children: "Subtotal (updates when changes are applied)"',
      );
      adapted = adapted.replace(
        startToken,
        "var NativeItemsForm = ({ preview, currencyCode }) => {\n  const editors = useBoundDraftItemEditors(preview.id);",
      );
      adapted = adapted.replace(
        "if (modalContent || isSubmitting) return;\n\t\t\tonSubmit();",
        "if (modalContent || isSubmitting) return;\n      e.preventDefault();\n      e.stopPropagation();\n\t\t\tonSubmit();",
      );
      adapted +=
        "const ItemsForm = (props) => jsx(DraftItemEditorsProvider, { draftId: props.preview.id, children: jsx(NativeItemsForm, props) }, props.preview.id);\n";
    } else {
      adapted = body.replace(
        "const onSubmit = form.handleSubmit(async (data) => {",
        "const submitValues = async (data) => {",
      );
      adapted = adapted.replace(
        startToken,
        `${startToken}\n  const editors = useBoundDraftItemEditors(preview.id);`,
      );
      // Read the registry synchronously: React's globalSubmitting snapshot may
      // still be stale when the native callback fires. Individual row saves
      // retain their native toast; a global save has one outer error owner.
      adapted = adapted.replaceAll(
        "toast.error(e.message);",
        "if (!editors.saving) toast.error(e.message);",
      );
      adapted = adapted.replace(
        "\t});\n\treturn /* @__PURE__ */ jsx(Form$2, {",
        "\t};\n  const onSubmit = form.handleSubmit(submitValues);\n  const globalSubmitting = useDraftItemEditor(preview.id, item.id, editing, form, submitValues);\n\treturn /* @__PURE__ */ jsx(Form$2, {",
      );
      adapted = adapted.replace(
        'children: /* @__PURE__ */ jsxs("div", {\n\t\t\t\tclassName: "bg-ui-bg-base shadow-elevation-card-rest',
        'children: jsx("fieldset", { disabled: globalSubmitting, className: "contents", children: /* @__PURE__ */ jsxs("div", {\n\t\t\t\tclassName: "bg-ui-bg-base shadow-elevation-card-rest',
      );
      const tail = "\t\t\t})\n\t\t})\n\t});\n};\n";
      if (!adapted.endsWith(tail))
        throw new Error(
          "Native item control boundary changed; review global item saving",
        );
      adapted =
        adapted.slice(0, -tail.length) + "\t\t\t}) })\n\t\t})\n\t});\n};\n";
      adapted = adapted.replaceAll(
        "disabled: isPending,",
        "disabled: isPending || globalSubmitting,",
      );
      if (index === 2) {
        // Native item update/action APIs cannot rename an existing custom item.
        // Keep the registered title for validation, without offering a no-op edit.
        adapted = adapted.replace(
          "jsx(Form$2.Item, { children: /* @__PURE__ */ jsx(Form$2.Control, { children: /* @__PURE__ */ jsx(Input, { ...field }) }) })",
          'jsxs(Form$2.Item, { children: [jsx(Form$2.Control, { children: jsx(Input, { ...field, readOnly: true, "aria-label": "Custom item title" }) }), jsx(Form$2.Hint, { children: "Replace the item to change its title." })] })',
        );
      }
    }
    return { start, end, adapted };
  });
  const adapted = sections
    .sort((a, b) => b.start - a.start)
    .reduce(
      (text, section) =>
        text.slice(0, section.start) +
        section.adapted +
        text.slice(section.end),
      source,
    );
  return (
    `import { DraftItemEditorsProvider, useBoundDraftItemEditors, useDraftItemEditor } from ${JSON.stringify(contextModule)};\n` +
    adapted
  );
}
