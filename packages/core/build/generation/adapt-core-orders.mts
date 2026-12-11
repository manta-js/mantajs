import path from "node:path";
const replace = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error(`Native Orders adaptation changed: ${before.slice(0, 80)}`);
  return source.replace(before, after);
};
/** Only Core's generated B2B copy is changed; native B2C sources remain intact. */
export function adaptCoreOrders(sourcePath: string, source: string, core: string): string {
  const file = sourcePath.replaceAll("\\", "/");
  if (file.endsWith("/hooks/table/filters/use-order-table-filters.tsx")) {
    source = `import { useOrderCompanyFilter } from ${JSON.stringify(path.join(core, "use-order-company-filter.ts"))};\nimport { sdk } from "../../../lib/client";\n` + source;
    source = replace(source, '  const { t } = useTranslation()', '  const { t } = useTranslation()\n  const companyFilter = useOrderCompanyFilter(sdk.client)');
    source = replace(source, '    const filters: Filter[] = []', '    const filters: Filter[] = [companyFilter]');
    return replace(source, '  }, [regions, sales_channels, t])', '  }, [regions, sales_channels, t, companyFilter])');
  }
  if (file.endsWith("/hooks/table/columns/use-order-table-columns.tsx")) {
    source = `import { OrderCompanyCell } from ${JSON.stringify(path.join(core, "order-company-identity.tsx"))};\n` + source;
    source = replace(source, 'header: () => <CustomerHeader />', 'header: () => <>Company</>');
    source = replace(source, '<CustomerCell customer={customer} />', '<OrderCompanyCell order={row.original} />');
    return replace(source, 'cell: ({ getValue }) => {\n                const customer = getValue()', 'cell: ({ getValue, row }) => {\n                const customer = getValue()');
  }
  if (file.endsWith("/orders/order-detail/components/order-customer-section/order-customer-section.tsx")) {
    source = `import { OrderCompanyIdentity } from ${JSON.stringify(path.join(core, "order-company-identity.tsx"))};\n` + source;
    source = replace(source, '<CustomerInfo.ID data={order} />\n      <CustomerInfo.Contact data={order} />\n      <CustomerInfo.Company data={order} />', '<OrderCompanyIdentity order={order} />');
    source = replace(source, '{t("fields.customer")}', '{t("fields.company")}');
    return replace(source, 'const canTransfer = canUpdateCustomers && canUpdateOrders', '// Company ownership is controlled by Core, never native Customer transfer.\n  const canTransfer = false');
  }
  return source;
}
