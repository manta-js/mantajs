import path from "node:path";
const replace = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error(`Native Buyer adaptation changed: ${before.slice(0, 100)}`);
  return source.replace(before, after);
};
/** Adapt only Core's generated B2B copy; native Customer sources stay intact. */
export function adaptCoreBuyers(sourcePath: string, source: string, core: string): string {
  const file = sourcePath.replaceAll("\\", "/");
  if (file.endsWith("/routes/b2b/buyers/buyer-companies.tsx"))
    return `export { BuyerCompaniesCell, BuyerCompaniesSection } from ${JSON.stringify(path.join(core, "buyer-company-identity.tsx"))};`;
  if (file.endsWith("/customer-list-table/customer-list-table.tsx")) {
    source = 'import { usePermissions } from "@medusajs/dashboard/hooks";\n' + source;
    source = replace(source, 't("customers.list.noRecordsMessage")', 't("b2b.buyers.noRecordsMessage")');
    source = replace(source, "const useColumns = () => {", 'const useColumns = () => {\n  const { hasPermission } = usePermissions();\n  const canReadCompanies = hasPermission("b2b_company:read");');
    source = replace(source, "[columns, space, t]", "[columns, space, t, canReadCompanies]");
    source = replace(source, '      ...columns,\n      ...(space === "b2b" ? [columnHelper.display({ id: "b2b_companies", header: t("b2b.buyers.companies"), cell: ({ row }) => <BuyerCompaniesCell customer={row.original} /> })] : []),',
      '      ...columns.slice(0, 3),\n      columnHelper.display({ id: "b2b_companies", header: t("b2b.buyers.companies"), meta: { disableRowLink: (row: { original: { b2b_companies?: { active: boolean; available?: boolean }[] } }) => canReadCompanies && !!row.original.b2b_companies?.some(company => company.active && company.available !== false) }, cell: ({ row }) => <BuyerCompaniesCell customer={row.original} /> }),\n      ...columns.slice(3),');
  }
  if (file.endsWith("/customer-general-section/customer-general-section.tsx")) {
    source = source.replace(/      <div className="grid grid-cols-2 items-center px-6 py-4 text-ui-fg-subtle">\n        <Text size="small" leading="compact" weight="plus">\n          \{t\("fields.company"\)\}[\s\S]*?      <\/div>\n/, "");
    if (source.includes("customer.company_name")) throw Error("Buyer Company field adaptation failed");
  }
  if (file.endsWith("/edit-customer-form/edit-customer-form.tsx")) {
    source = replace(source, '  company_name: zod.string().optional(),\n', '');
    source = replace(source, '      company_name: customer.company_name || "",\n', '');
    source = replace(source, '        company_name: data.company_name || null,\n', '');
    source = source.replace(/            <Form.Field\n              control=\{form.control\}\n              name="company_name"[\s\S]*?            \/>\n/, "");
    if (source.includes("company_name")) throw Error("Buyer edit Company field adaptation failed");
  }
  if (file.endsWith("/customer-edit/customer-edit.tsx"))
    source = replace(source, 't("customers.edit.header")', 't("b2b.buyers.editHeader")');
  if (file.endsWith("/hooks/table/filters/use-customer-table-filters.tsx"))
    source = replace(source, 'const isGroupsExcluded = exclude?.includes("groups")', 'const isGroupsExcluded = true');
  if (file.endsWith("/customers/customer-detail/customer-detail.tsx")) {
    source = replace(source, '    { fields: "+*addresses" },', '    undefined,');
    // Core shares the host PermissionGuard and its real authorization context.
    // This native requirements collector is informational and not a public host export.
    source = replace(source, 'import { PermissionsRequirementsProvider } from "../../../providers/permissions-provider"\n', '');
    source = replace(source, '    <PermissionsRequirementsProvider>', '    <>');
    source = replace(source, '    </PermissionsRequirementsProvider>', '    </>');
    source = replace(source, 'preferredLayoutId={CORE_LAYOUT_IDS.TWO_COLUMN}', 'preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}');
    const start = source.indexOf('          side: (');
    const end = source.indexOf('          ),', start);
    if (start < 0 || end < 0) throw Error('Native Buyer address layout changed');
    source = source.slice(0, start) + source.slice(end + '          ),'.length);
    // View configurations may restore customer-only sections/columns; the
    // standard native Order table is used for this scoped Company-order view.
    source = replace(source, '  const isViewConfigEnabled = useFeatureFlag("view_configurations")', '  const isViewConfigEnabled = false');
  }
  if (file.endsWith("/customers/customer-detail/loader.ts"))
    source = replace(source, '      fields: "+*addresses",', '      // Buyer pages do not load personal addresses.');
  if (file.endsWith("/customer-order-section/customer-order-section.tsx")) {
    source = replace(source, "      customer_id: customer.id,\n", "");
    source = replace(source, "      ...searchParams,", "      ...searchParams,\n      ...{ buyer_id: customer.id },");
    source = replace(source, '  const canTransferOwnership = canUpdateCustomers && canUpdateOrders', '  // Company attribution is controlled by Core, never native Customer transfer.\n  const canTransferOwnership = false');
    source = replace(source, 'useOrderTableColumns({ exclude: ["customer"] })', 'useOrderTableColumns()');
  }
  if (file.endsWith("/hooks/api/customers.tsx")) {
    source = source.replaceAll('const { sdk } = useCommerceSpace()', 'const { sdk, scope } = useCommerceSpace()');
    source = source.replaceAll('queryKey: customersQueryKeys.lists()', 'queryKey: scope(customersQueryKeys.lists())');
    source = source.replaceAll('queryKey: customersQueryKeys.detail(id)', 'queryKey: scope(customersQueryKeys.detail(id))');
  }
  return source;
}
