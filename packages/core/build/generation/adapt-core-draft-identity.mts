import path from "node:path";
const once = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error("Native draft Company identity boundary changed");
  return source.replace(before, after);
};
/** Shared by the three generated B2B Draft pages; native B2C stays intact. */
export function adaptCoreDraftIdentity(source: string, core: string) {
  const start = source.indexOf("// src/admin/components/draft-orders/customer-section.tsx\n");
  const end = source.indexOf("// src/admin/components/draft-orders/general-section.tsx", start);
  if (start < 0 || end <= start) throw Error("Native draft Company identity section changed");
  let section = source.slice(start, end);
  section = once(section, 'var Header = () => {', 'var Header = () => {\n  const { t } = useCoreDraftCompanyTranslation();');
  section = once(section, 'children: "Customer"', 'children: t("fields.company")');
  section = once(section, 'jsx(ID$1, { order }),\n\t\t\t/* @__PURE__ */ jsx(Contact, { order })', 'jsx(CoreDraftCompanyIdentity, { order })');
  section = once(section, 'jsx(Addresses, { order })', 'jsx(PermissionGuard, { permissions: ["customer:read", "customer_address:read"], requireAll: true, children: jsx(Addresses, { order }) })');
  const adapted = source.slice(0, start) + section + source.slice(end);
  const imports = adapted.search(/^import\s/m);
  if (imports < 0) throw Error("Native draft Company identity import boundary changed");
  // Later adapters verify the version/license preamble and hashed native item
  // sections. Insert beside native imports rather than ahead of that preamble.
  return adapted.slice(0, imports) + `import { OrderCompanyIdentity as CoreDraftCompanyIdentity } from ${JSON.stringify(path.join(core, "order-company-identity.tsx"))};\nimport { useTranslation as useCoreDraftCompanyTranslation } from "react-i18next";\n` + adapted.slice(imports);
}
