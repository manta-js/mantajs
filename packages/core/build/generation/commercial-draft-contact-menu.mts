import { createHash } from "node:crypto";
// Keep the existing native-header hash and immutable Company action exclusions.
export function adaptCompanyContactMenu(source: string) {
  const start = source.indexOf("var Header = () => {");
  const end = source.indexOf("var ID$1 =", start);
  const header = source.slice(start, end);
  if (start < 0 || end < start || createHash("sha256").update(header).digest("hex") !==
      "9db80503c6ef610ce3bacf0fd1104d18a500f69e6c367692fc72df7b21f2cc5c")
    throw Error("Native Customer actions changed; review negotiation Company routes");
  const adapted = header.replace(
    "const canTransfer = hasAllPermissions(TRANSFER_DRAFT_ORDER_PERMISSIONS);",
    "const canTransfer = false;",
  ).replace(/, \{\n\t\t\tlabel: t\("addresses\.billingAddress\.editHeader"\),[\s\S]*?jsx\(CurrencyDollar, \{\}\)\n\t\t\}/, "");
  if (adapted.includes('to: "billing-address"') || !adapted.includes("const canTransfer = false;"))
    throw Error("Negotiation customer actions must preserve company ownership and billing");
  return source.slice(0, start) + adapted + source.slice(end);
}
