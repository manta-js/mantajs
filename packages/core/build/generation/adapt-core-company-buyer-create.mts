import path from "node:path";
const once = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error(`Native Company Buyer create changed: ${before.slice(0, 70)}`);
  return source.replace(before, after);
};
/** Adapt only the generated Core Company route; native B2C source stays untouched. */
export function adaptCoreCompanyBuyerCreate(file: string, source: string, core: string) {
  if (file.endsWith("/customers/customer-create/customer-create.tsx")) {
    source = 'import { useParams } from "react-router-dom";\n' + source;
    source = once(source, 'export const CustomerCreate = () => {', 'export const CustomerCreate = () => {\n  const { id } = useParams()');
    return once(source, '<RouteFocusModal>', '<RouteFocusModal prev={`/b2b/companies/${encodeURIComponent(id || "")}`}>');
  }
  if (!file.endsWith("/customers/customer-create/components/create-customer-form/create-customer-form.tsx")) return source;
  source = once(source, 'import { useCreateCustomer } from "../../../../../hooks/api/customers"', `import { useCreateCompanyBuyer } from ${JSON.stringify(path.join(core, "use-create-company-buyer.ts"))};\nimport { sdk } from "../../../../../lib/client";`);
  source = once(source, 'useCreateCustomer()', 'useCreateCompanyBuyer(sdk.client)');
  source = once(source, 'const { mutateAsync, isPending } = useCreateCompanyBuyer(sdk.client)', 'const { mutateAsync, isPending, companyName } = useCreateCompanyBuyer(sdk.client)');
  source = once(source, 't("customers.create.header")', 't("b2b.buyers.createHeader")');
  source = once(source, 't("customers.create.hint")', 't("b2b.buyers.createHint", { company: companyName || t("b2b.buyers.companyUnavailable") })');
  source = once(source, 't("customers.create.successToast", {', 't("b2b.buyers.createSuccessToast", { company: companyName || t("b2b.buyers.companyUnavailable"),');
  source = once(source, '  company_name: zod.string().optional(),\n', '');
  source = once(source, '      company_name: "",\n', '');
  source = once(source, '        company_name: data.company_name || undefined,\n', '');
  const field = /              <Form\.Field\n                control=\{form.control\}\n                name="company_name"[\s\S]*?\n              \/>/g;
  const matches = [...source.matchAll(field)];
  if (matches.length !== 1) throw Error("Native Company Buyer personal Company field changed");
  source = source.replace(field, "");
  return once(source, 'handleSuccess(`/customers/${customer.id}`)', 'handleSuccess(`/b2b/buyers/${encodeURIComponent(customer.id)}`)');
}
