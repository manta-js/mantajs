import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { adaptCoreBuyers } from "../build/generation/adapt-core-buyers.mts";
const root=fileURLToPath(new URL('../../../',import.meta.url));
const native=path.join(root,'packages/dashboard/src');
const core=path.join(root,'packages/core/src/admin/commerce');
const source=(name:string)=>readFileSync(path.join(native,name),'utf8');
const adapted=(name:string)=>adaptCoreBuyers(path.join(native,name),source(name),core);
test('Buyer directory keeps native customer fields, account controls and compact Company insertion',()=>{
 const columns=source('hooks/table/columns/use-customer-table-columns.tsx');
 assert.ok(columns.indexOf('accessor("email"')<columns.indexOf('id: "name"'));
 assert.ok(columns.indexOf('id: "name"')<columns.indexOf('accessor("has_account"'));
 assert.match(columns,/<AccountCell hasAccount={getValue\(\)}/);
 const list=adapted('routes/customers/customer-list/components/customer-list-table/customer-list-table.tsx');
 assert.match(list,/columns\.slice\(0, companyIndex\)/);assert.match(list,/header: t\("b2b.buyers.companies"\)/);assert.match(list,/columns\.slice\(companyIndex\)/);
 for(const field of ['email','first_name','last_name','has_account','created_at','updated_at']) assert.ok(list.includes(`key: "${field}"`));
 assert.match(list,/b2b\.buyers\.noRecordsMessage/);assert.doesNotMatch(list,/customers\.list\.noRecordsMessage/);
 assert.match(list,/CustomerActions/);assert.match(list,/useCustomerTableFilters/);
});
test('Buyer detail retains native general, Orders, Companies and native Metadata/JSON without personal addresses',()=>{
 const detail=adapted('routes/customers/customer-detail/customer-detail.tsx');
 assert.match(detail,/<CustomerGeneralSection customer={customer}/);assert.match(detail,/<CustomerOrderSection customer={customer}/);
 assert.match(detail,/<BuyerCompaniesSection customer={customer}/);assert.match(detail,/detailPageDefaultEntries\(customer\)/);
 assert.doesNotMatch(detail,/<CustomerAddressSection/);assert.doesNotMatch(detail,/fields: "\+\*addresses"/);
 assert.match(detail,/CORE_LAYOUT_IDS.SINGLE_COLUMN/);
 const loader=adapted('routes/customers/customer-detail/loader.ts');assert.doesNotMatch(loader,/fields: "\+\*addresses"/);
 const orders=adapted('routes/customers/customer-detail/components/customer-order-section/customer-order-section.tsx');
 assert.match(orders,/buyer_id: customer\.id/);assert.doesNotMatch(orders,/customer_id: customer\.id/);assert.match(orders,/const canTransferOwnership = false/);
 assert.match(orders,/useOrderTableColumns\(\)/);
});
test('Buyer edit and metadata use original native validators/forms and scoped cache invalidation',()=>{
 const edit='routes/customers/customer-edit/components/edit-customer-form/edit-customer-form.tsx';
 assert.doesNotMatch(adapted(edit),/company_name/);assert.match(source(edit),/zodResolver\(EditCustomerSchema\)/);
 assert.match(source(edit),/disabled={customer.has_account}/);
 const metadata='routes/customers/customer-metadata/customer-metadata.tsx';assert.equal(adapted(metadata),source(metadata));
 const hooks=adapted('hooks/api/customers.tsx');assert.match(hooks,/queryKey: scope\(customersQueryKeys\.detail\(id\)\)/);
 assert.match(hooks,/queryKey: scope\(customersQueryKeys\.lists\(\)\)/);
});

test('Buyer general and edit omit personal company while native B2C keeps it',()=>{
 const general='routes/customers/customer-detail/components/customer-general-section/customer-general-section.tsx';
 assert.doesNotMatch(adapted(general),/customer.company_name/);assert.match(source(general),/customer.company_name/);
 assert.match(adapted('routes/customers/customer-edit/customer-edit.tsx'),/b2b.buyers.editHeader/);
 assert.match(adapted('hooks/table/filters/use-customer-table-filters.tsx'),/const isGroupsExcluded = true/);
});


test('Buyer directory keeps personal native account conditional on actual commerce mode without global lifecycle',()=>{
 const columns=adapted('hooks/table/columns/use-customer-table-columns.tsx');
 assert.match(columns,/personalAccount \? \[columnHelper/);assert.match(columns,/<AccountCell/);assert.match(columns,/b2b.buyers.personalAccount/);
 const filters=adapted('hooks/table/filters/use-customer-table-filters.tsx');assert.match(filters,/personalAccount \? \[hasAccountFilter\]/);assert.doesNotMatch(filters,/key: "lifecycle"/);
 const query=adapted('hooks/table/query/use-customer-table-query.tsx');assert.match(query,/has_account:/);assert.doesNotMatch(query,/lifecycle/);
 const general=adapted('routes/customers/customer-detail/components/customer-general-section/customer-general-section.tsx');assert.match(general,/Heading level="h1"/);assert.match(general,/BuyerInviteAction customer=\{customer\}/);assert.match(general,/personalAccount && <StatusBadge/);
});
