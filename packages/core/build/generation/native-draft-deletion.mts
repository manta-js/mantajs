import { createHash } from "node:crypto";

// Both reviewed sections are the same Medusa2.23.1 GeneralSection: the second
// has the existing negotiation adapter's delete/sales-channel permissions off.
const reviewed = new Set([
  "c7f4313acf39af99a631ec73f0448444854b57fc7a60fa512fd96578fe07f788",
  "1da2ffa796bf0eb453f4cc0e887bfee7e007a8b156d525ac6e7d8c1f1570f8f8",
]);
export function adaptNativeDraftDeletion(source: string) {
  if (!source.startsWith("// Adapted from @medusajs/draft-order 2.23.1 (MIT),"))
    throw Error("Native draft version changed; review permanent deletion");
  const start = source.indexOf("var GeneralSection = ({ order }) => {");
  const end = source.indexOf(
    "// src/admin/components/draft-orders/json-view-section.tsx",
    start,
  );
  const section = source.slice(start, end);
  if (
    start < 0 ||
    end < start ||
    !reviewed.has(createHash("sha256").update(section).digest("hex"))
  )
    throw Error(
      "Native draft GeneralSection changed; review permanent deletion",
    );
  const adapted = section
    .replace(
      "var GeneralSection = ({ order }) => {",
      "var GeneralSection = ({ order }) => {\n  const prompt = usePrompt();",
    )
    .replace(
      "\t\t\tonClick: async () => {\n\t\t\t\ttry {",
      `\t\t\tonClick: async () => {
        if (!await prompt({
          title: "Delete draft order?",
          description: "This permanently deletes the draft order from the database. This action cannot be undone.",
          variant: "confirmation"
        })) return;
\t\t\t\ttry {`,
    );
  return source.slice(0, start) + adapted + source.slice(end);
}
