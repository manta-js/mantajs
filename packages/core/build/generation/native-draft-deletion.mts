import { createHash } from "node:crypto";

// Both reviewed sections are the same Medusa2.25.9 GeneralSection: the second
// has the existing negotiation adapter's delete/sales-channel permissions off.
const reviewed = new Set([
  "bb3a2f9a31d88f3b9d862888bdefa4128eb4714f9c840aec1e9e6ea840b36a31",
  "4a38c7fdba152b9c5addd80d38e6f2ceddea4b7d2b1260af59f1620c9cb4eeb0",
]);
export function adaptNativeDraftDeletion(source: string) {
  if (!source.startsWith("// Adapted from @medusajs/draft-order 2.25.9 (MIT),"))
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
