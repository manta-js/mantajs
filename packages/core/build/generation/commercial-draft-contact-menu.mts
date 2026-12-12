import { createHash } from "node:crypto";
// Keep the existing native-header hash and immutable Company action exclusions.
export function adaptCompanyContactMenu(source: string) {
  const start = source.indexOf("var Header = () => {");
  const end = source.indexOf("var ID$1 =", start);
  const header = source.slice(start, end);
  if (start < 0 || end < start || createHash("sha256").update(header).digest("hex") !==
      "bdb73cc1775ba2e6b33d707d3ae058f72f37a93aa61c08bcd8501ffa86a8b44e")
    throw Error("Native Customer actions changed; review negotiation Company routes");
  const adapted = header.replace(
    "const canTransfer = hasAllPermissions(TRANSFER_DRAFT_ORDER_PERMISSIONS);",
    "const canTransfer = false;",
  ).replace(/, \{\n\t\t\tlabel: "Edit billing address",[\s\S]*?jsx\(CurrencyDollar, \{\}\)\n\t\t\}/, "");
  return source.slice(0, start) + adapted + source.slice(end);
}
