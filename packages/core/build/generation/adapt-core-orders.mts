import path from "node:path";
const replace = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error(`Native Orders adaptation changed: ${before.slice(0, 80)}`);
  return source.replace(before, after);
};
/** Only Core's generated B2B copy is changed; native B2C sources remain intact. */
export function adaptCoreOrders(sourcePath: string, source: string, core: string): string {
  const file = sourcePath.replaceAll("\\", "/");
  if (file.endsWith("/orders/order-list/components/order-list-table/order-list-table.tsx")) {
    source = `import { useCompanyOrderScope } from ${JSON.stringify(path.join(core, "company-order-scope.tsx"))};\nimport { fixedCompanyOrderQuery, companyOrderExportPath } from ${JSON.stringify(path.join(core, "company-order-query.ts"))};\n` + source;
    source = replace(source, '  const spacePath = useSpacePath()', '  const spacePath = useSpacePath()\n  const companyId = useCompanyOrderScope()\n  const prefix = companyId ? "cmpord" : undefined');
    source = replace(source, '    pageSize: PAGE_SIZE,\n  })\n\n  const { orders', '    pageSize: PAGE_SIZE,\n    prefix,\n  })\n\n  const { orders');
    source = replace(source, '  const columns = useOrderTableColumns({})', '  const columns = useOrderTableColumns({ exclude: companyId ? ["company"] : [] })');
    source = replace(source, '      ...searchParams,', '      ...(companyId ? fixedCompanyOrderQuery(searchParams, companyId) : searchParams),');
    source = replace(source, '    count,\n    pageSize: PAGE_SIZE,\n  })', '    count,\n    pageSize: PAGE_SIZE,\n    prefix,\n  })');
    source = replace(source, '<Link to={`export${location.search}`}>', '<Link to={companyId ? companyOrderExportPath(raw, companyId) : `export${location.search}`} state={companyId ? { restore_params: location.search.replace(/^\\?/, "") } : undefined}>');
    source = replace(source, '        queryObject={raw}', '        prefix={prefix}\n        queryObject={companyId ? { ...raw, company_id: undefined } : raw}');
    return replace(source, '      <Outlet />', '      {!companyId && <Outlet />}');
  }
  if (file.endsWith("/hooks/table/filters/use-order-table-filters.tsx")) {
    source = `import { useOrderSalesFilter } from ${JSON.stringify(path.join(core, "use-order-sales-filter.ts"))};\nimport { useOrderCompanyFilter } from ${JSON.stringify(path.join(core, "use-order-company-filter.ts"))};\nimport { sdk } from "../../../lib/client";\n` + source;
    source = replace(source, '  const { t } = useTranslation()', '  const { t } = useTranslation()\n  const companyFilter = useOrderCompanyFilter(sdk.client)\n  const salesFilter = useOrderSalesFilter(sdk.client)');
    source = replace(source, '    const filters: Filter[] = []', '    const filters: Filter[] = [...(companyFilter ? [companyFilter] : []), ...(salesFilter ? [salesFilter] : [])]');
    return replace(source, '  }, [regions, sales_channels, t])', '  }, [regions, sales_channels, t, companyFilter, salesFilter])');
  }
  if (file.endsWith("/hooks/table/query/use-order-table-query.tsx")) {
    source = `import { useCompanyOrderScope } from ${JSON.stringify(path.join(core, "company-order-scope.tsx"))};\n` + source;
    source = replace(source, '  const { space } = useCommerceSpace()', '  const { space } = useCommerceSpace()\n  const fixedCompanyId = useCompanyOrderScope()');
    source = replace(source, '...(space === "b2b" ? ["company_id", "status"] : []),', '...(space === "b2b" ? ["company_id", "status", ...(!fixedCompanyId ? ["portfolio"] : [])] : []),');
    source = replace(source, '    company_id,\n    status,', '    company_id,\n    status,\n    portfolio,');
    source = replace(source, '{ company_id?: string }', '{ company_id?: string; portfolio?: string }');
    return replace(source, '          company_id,\n          status:', '          company_id,\n          ...(!fixedCompanyId ? { portfolio } : {}),\n          status:');
  }
  if (file.endsWith("/hooks/table/columns/use-order-table-columns.tsx")) {
    source = `import { useTranslation } from "react-i18next";\nimport { OrderCompanyCell } from ${JSON.stringify(path.join(core, "order-company-identity.tsx"))};\n` + source;
    source = replace(source, '  const { canRead: canReadCustomers } = useCustomerPermissions()', '  const { canRead: canReadCustomers } = useCustomerPermissions()\n  const { t } = useTranslation()');
    source = replace(source, '    []\n  )', '    [canReadCustomers, canReadSalesChannels, t]\n  )');
    return replace(source, '      ...(canReadCustomers', `      columnHelper.display({
        id: "company",
        header: () => <>{t("fields.company")}</>,
        cell: ({ row }) => <OrderCompanyCell order={row.original} />,
      }),
      ...(canReadCustomers`);
  }
  if (file.endsWith("/components/table/data-table/data-table-root/data-table-root.tsx")) {
    return replace(source, 'const shouldRenderAsLink = !!to && !isSelectCell', 'const skipRowLink = cell.column.columnDef.meta?.disableRowLink\n                      const shouldRenderAsLink = !!to && !isSelectCell && !(typeof skipRowLink === "function" ? skipRowLink(row) : skipRowLink)');
  }
  if (file.endsWith("/orders/order-detail/order-detail.tsx")) {
    return replace(source, '<PermissionGuard permission="customer:read">\n                <OrderCustomerSection order={order} />', '<PermissionGuard permission="order:read">\n                <OrderCustomerSection order={order} />');
  }
  if (file.endsWith("/orders/order-detail/components/order-customer-section/order-customer-section.tsx")) {
    source = `import { usePermissions as useOrderIdentityPermissions } from "@medusajs/dashboard/hooks";\nimport { OrderCompanyIdentity } from ${JSON.stringify(path.join(core, "order-company-identity.tsx"))};\n` + source;
    source = replace(source, '<CustomerInfo.ID data={order} />\n      <CustomerInfo.Contact data={order} />\n      <CustomerInfo.Company data={order} />', '<OrderCompanyIdentity order={order} />');
    source = replace(source, '{t("fields.customer")}', '{t("fields.company")}');
    source = replace(source, 'permission="customer_address:read"', 'permissions={["customer:read", "customer_address:read"]} requireAll');
    source = replace(source, '  const { canUpdate: canUpdateCustomers } = useCustomerPermissions()', '  const { canUpdate: canUpdateCustomers } = useCustomerPermissions()\n  const { hasPermission } = useOrderIdentityPermissions()\n  const canReadContact = hasPermission("customer:read")');
    source = replace(source, 'const canUpdateAddresses = canUpdateOrderAddresses && canUpdateOrders', 'const canUpdateAddresses = canUpdateOrderAddresses && canUpdateOrders && canReadContact');
    source = replace(source, 'if (canUpdateOrders)', 'if (canUpdateOrders && canReadContact)');
    return replace(source, 'const canTransfer = canUpdateCustomers && canUpdateOrders', '// Company ownership is controlled by Core, never native Customer transfer.\n  const canTransfer = false');
  }
  return source;
}

export function adaptCompanyOrdersSource(source: string, nativeRoot: string) {
  return replace(source, '"@manta/native-order-list"', JSON.stringify(path.join(nativeRoot, "routes/orders/order-list/components/order-list-table/order-list-table")));
}
