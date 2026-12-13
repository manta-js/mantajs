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
  source = 'import { CompanyRoleSelect } from ' + JSON.stringify(path.join(core, "../components/company-role-select.tsx")) + ';\n' + source;
  source = once(source, '  email: zod.string().email(),', '  email: zod.string().email(),\n  role: zod.enum(["admin", "employee"]),');
  source = once(source, '      email: "",', '      email: "",\n      role: "admin",');
  source = once(source, '        email: data.email,', '        email: data.email,\n        role: data.role,');
  source = once(source, '<div className="grid grid-cols-1 gap-4 md:grid-cols-2">', `<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Form.Field control={form.control} name="role" render={({ field }) => <Form.Item><Form.Control><CompanyRoleSelect value={field.value} onChange={field.onChange} disabled={isPending} /></Form.Control><Form.ErrorMessage /></Form.Item>} />`);
  source = once(source, 'useCreateCustomer()', 'useCreateCompanyBuyer(sdk.client)');
  source = 'import { useState } from "react";\n' +
    `import type { BuyerOnboardingReceipt } from ${JSON.stringify(path.join(core, "../lib/company-onboarding.ts"))};\n` +
    `import { BuyerOnboardingReceiptView } from ${JSON.stringify(path.join(core, "../routes/b2b/invitations/components/onboarding-receipt.tsx"))};\n` +
    `import { invitationErrorMessage } from ${JSON.stringify(path.join(core, "../lib/invitation-error-message.ts"))};\n` + source;
  source = once(source, 'const { mutateAsync, isPending } = useCreateCompanyBuyer(sdk.client)', 'const { mutateAsync, isPending, reset, companyName, companyId } = useCreateCompanyBuyer(sdk.client)\n  const [receipt, setReceipt] = useState<BuyerOnboardingReceipt | null>(null)');
  source = once(source, 't("customers.create.header")', 't("b2b.buyers.createHeader")');
  source = once(source, 't("customers.create.hint")', 't("b2b.buyers.createHint", { company: companyName || t("b2b.buyers.companyUnavailable") })');
  for (const name of ["company_name", "first_name", "last_name", "phone"]) {
    source = once(source, `  ${name}: zod.string().optional(),\n`, "");
    source = once(source, `      ${name}: "",\n`, "");
    source = once(source, `        ${name}: data.${name} || undefined,\n`, "");
    const field = new RegExp(String.raw`              <Form\.Field\n                control=\{form\.control\}\n                name="${name}"[\s\S]*?\n              \/>`, "g");
    if ([...source.matchAll(field)].length !== 1) throw Error(`Native Company Buyer ${name} field changed`);
    source = source.replace(field, "");
  }
  source = once(source, 't("actions.create")', 't("b2b.buyers.invite")');
  const success = /        onSuccess: \(\{ customer \}\) => \{[\s\S]*?\n        \},/;
  if (!success.test(source)) throw Error("Native Company Buyer success boundary changed");
  source = source.replace(success, '        onSuccess: (result) => { setReceipt(result); reset(); },');
  source = once(source, 'toast.error(error.message)', 'toast.error(invitationErrorMessage(error))');
  const receipt = `  if (receipt) return (
    <RouteFocusModal.Form form={form}>
      <RouteFocusModal.Header />
      <RouteFocusModal.Body className="flex flex-1 flex-col items-center overflow-y-auto py-16">
        <div className="flex w-full max-w-[720px] flex-col gap-y-8"><BuyerOnboardingReceiptView receipt={receipt} /></div>
      </RouteFocusModal.Body>
      <RouteFocusModal.Footer><Button size="small" variant="secondary" onClick={() => handleSuccess("/b2b/companies/" + encodeURIComponent(companyId || ""))}>{t("actions.close")}</Button></RouteFocusModal.Footer>
    </RouteFocusModal.Form>
  )

`;
  return once(source, "  return (\n    <RouteFocusModal.Form", receipt + "  return (\n    <RouteFocusModal.Form");
}
