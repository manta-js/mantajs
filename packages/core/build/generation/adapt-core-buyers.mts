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
    source = replace(source, '      ...columns,\n      ...(space === "b2b" ? [columnHelper.display({ id: "b2b_companies", header: t("b2b.buyers.companies"), cell: ({ row }) => <BuyerCompaniesCell customer={row.original} /> })] : []),',
      '      ...columns.slice(0, 3),\n      columnHelper.display({ id: "b2b_companies", header: "Company", meta: { disableRowLink: true }, cell: ({ row }) => <BuyerCompaniesCell customer={row.original} /> }),\n      ...columns.slice(3),');
  }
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
