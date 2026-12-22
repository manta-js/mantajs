import { createHash } from "node:crypto";

// Reviewed against the Core snapshot of @medusajs/draft-order 2.25.1. A bound
// negotiation owns its lifetime and sales channel; native deletion/conversion
// must not bypass the negotiation's confirmation workflow.
const reviewed = [
  {
    start: "var GeneralSection = ({ order }) => {",
    end: "// src/admin/components/draft-orders/json-view-section.tsx",
    sha256: "c7f4313acf39af99a631ec73f0448444854b57fc7a60fa512fd96578fe07f788",
    adapt(section: string) {
      return section
        .replace(
          'const canDelete = hasPermission("order:delete");',
          "const canDelete = false;",
        )
        .replace(
          "const canEditSalesChannel = hasAllPermissions(EDIT_DRAFT_ORDER_SALES_CHANNEL_PERMISSIONS);",
          "const canEditSalesChannel = false;",
        );
    },
  },
  {
    start: "var Footer = ({ order }) => {",
    end: "// src/admin/routes/draft-orders/[id]/page.tsx",
    sha256: "cb04521ab88a8c81bec1a9769f4e7200e230a2ef4a57ea8348a82bb95e65921a",
    adapt(section: string) {
      // Preserve the reviewed Medusa footer shell, never its direct conversion
      // mutation. Only the bound proposal supplies the permitted actions.
      const start = section.indexOf('return /* @__PURE__ */ jsx("div", {');
      const actions = section.indexOf("children:", start);
      if (start < 0 || actions < 0) throw Error("Native draft footer changed");
      return `const Footer = ({ children }) => {
        ${section.slice(start, actions)}children
        });
      };\n`;
    },
  },
];
export function adaptBoundNegotiationDraft(source: string) {
  if (!source.startsWith("// Adapted from @medusajs/draft-order 2.25.1 (MIT),"))
    throw Error(
      "Native negotiation draft version changed; review its scoped adapters",
    );
  const sections = reviewed.map((rule) => {
    const start = source.indexOf(rule.start);
    const end = source.indexOf(rule.end, start);
    if (
      start < 0 ||
      end < start ||
      createHash("sha256").update(source.slice(start, end)).digest("hex") !==
        rule.sha256
    )
      throw Error(
        "Native negotiation draft action changed; review its scoped adapters",
      );
    return { start, end, contents: rule.adapt(source.slice(start, end)) };
  });
  return sections
    .sort((a, b) => b.start - a.start)
    .reduce(
      (text, section) =>
        text.slice(0, section.start) +
        section.contents +
        text.slice(section.end),
      source,
    );
}
