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
  const statusImport = `import { BuyerLifecycleStatus } from ${JSON.stringify(path.join(core, "../components/buyer-lifecycle.tsx"))};\n`;
  const inviteImport = `import { BuyerInviteAction } from ${JSON.stringify(path.join(core, "../components/buyer-invite.tsx"))};\n`;
  if (file.endsWith("/hooks/table/columns/use-customer-table-columns.tsx")) {
    source = statusImport + 'import { useTranslation } from "react-i18next";\n' + source;
    source = replace(source, '  return useMemo(', '  const { t } = useTranslation();\n  return useMemo(');
    source = replace(source, 'header: () => <AccountHeader />,', 'header: () => t("b2b.buyers.lifecycle"),');
    source = replace(source, 'cell: ({ getValue }) => <AccountCell hasAccount={getValue()} />,', 'cell: ({ row }) => <BuyerLifecycleStatus customer={row.original} />,');
    source = replace(source, '    []\n', '    [t]\n');
  }
  if (file.endsWith("/hooks/table/query/use-customer-table-query.tsx")) {
    source = replace(source, '      "has_account",', '      "lifecycle",');
    source = replace(source, 'has_account, q, order', 'lifecycle, q, order');
    source = replace(source, '  const searchParams: HttpTypes.AdminCustomerFilters = {', '  const searchParams: HttpTypes.AdminCustomerFilters & { lifecycle?: string } = {');
    source = replace(source, '    has_account: has_account ? has_account === "true" : undefined,', '    lifecycle,');
  }
  if (file.endsWith("/customer-list-table/customer-list-table.tsx")) {
    source = inviteImport + source;
    source = replace(source, '        {!isB2B && (', '        <BuyerInviteAction />\n        {!isB2B && (');
    source = replace(source, '          { key: "has_account", label: t("customers.hasAccount") },', '          { key: "has_account", label: t("b2b.buyers.account_created") },');
    source = replace(source, 't("customers.list.noRecordsMessage")', 't("b2b.buyers.noRecordsMessage")');
    source = replace(source, '      ...columns,\n      ...(space === "b2b" ? [columnHelper.display({ id: "b2b_companies", header: t("b2b.buyers.companies"), cell: ({ row }) => <BuyerCompaniesCell customer={row.original} /> })] : []),',
      '      ...columns.slice(0, 3),\n      columnHelper.display({ id: "b2b_companies", header: t("b2b.buyers.companies"), cell: ({ row }) => <BuyerCompaniesCell customer={row.original} /> }),\n      ...columns.slice(3),');
  }
  if (file.endsWith("/customer-general-section/customer-general-section.tsx")) {
    source = statusImport + inviteImport + source;
    source = replace(source, '<Heading>{customer.email}</Heading>', '<Heading level="h1">{name || customer.email}</Heading>');
    source = replace(source, '<StatusBadge color={statusColor}>{statusText}</StatusBadge>', '<BuyerLifecycleStatus customer={customer} />\n          <BuyerInviteAction customer={customer} />');
    source = source.replace(/  const statusColor = customer.has_account[\s\S]*?t\("customers.fields.guest"\)\n/, "");
    source = replace(source, '{t("fields.name")}', '{t("fields.email")}');
    source = replace(source, '{name || "-"}', '{customer.email || "-"}');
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
  if (file.endsWith("/hooks/table/filters/use-customer-table-filters.tsx")) {
    source = replace(source, 'const isGroupsExcluded = exclude?.includes("groups")', 'const isGroupsExcluded = true');
    const start = source.indexOf('  const hasAccountFilter: Filter = {');
    const end = source.indexOf('  const dateFilters:', start);
    if (start < 0 || end < 0) throw Error("Native account filter changed");
    source = source.slice(0, start) + `  const hasAccountFilter: Filter = {
    key: "lifecycle", label: t("b2b.buyers.lifecycle"), type: "select", multiple: false,
    options: ["not_invited", "invited", "account_created", "expired", "revoked", "invitation_accepted"].map(value => ({ value, label: t(\`b2b.buyers.\${value}\`) })),
  }\n\n` + source.slice(end);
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
