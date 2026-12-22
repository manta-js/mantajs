import { DataTableStatusCell } from "../../../components/native-table-status-cell";
import { coreLabel } from "../../../i18n/core-labels";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { CreditCard } from "@medusajs/icons";
import { createDataTableColumnHelper } from "@medusajs/ui";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RemoteTable } from "../../../components/table";
import { formattingLocale, date, type Row } from "../../../lib/api";

const statusColors: Record<string, "green" | "orange" | "red"> = { authorized: "orange", partially_captured: "orange", captured: "green", partially_refunded: "orange", refunded: "red", canceled: "red" };
const helper = createDataTableColumnHelper<Row>();
const Payments = () => {
  const { t } = useTranslation();
  const statusLabels: Record<string, string> = {
  authorized: t("b2b.payments.authorized"), partially_captured: t("b2b.payments.partiallyCaptured"), captured: t("b2b.payments.captured"),
  partially_refunded: t("b2b.payments.partiallyRefunded"), refunded: t("b2b.payments.refunded"), canceled: t("b2b.payments.canceled"),
};
  const amount = (value: string, currency: string) => new Intl.NumberFormat(formattingLocale(), {style: "currency", currency}).format(Number(value));
  const providerName = (id: string) => {
    if (id.startsWith("pp_bank-transfer_")) return t("b2b.payments.bankTransfer");
    const name = id.startsWith("pp_") ? id.split("_")[1] : id;
    return name.replaceAll("-", " ").replace(/\b\w/g, value => value.toUpperCase());
  };
  const columns = [
    helper.accessor("order_display_id", { header: t("b2b.payments.order"), cell: ({row}) => <Link className="font-medium hover:underline" to={`/b2b/orders/${row.original.order_id}`}>#{row.original.order_display_id}</Link> }),
    helper.accessor("company_name", {header: t("b2b.payments.company"), cell: ({row}) => <span className="block max-w-48 truncate" title={row.original.company_name}>{row.original.company_name || t("b2b.payments.deletedCompany")}</span>}),
    helper.accessor("provider_id", {header: t("b2b.payments.paymentMethod"), cell: ({getValue}) => <span title={getValue()}>{providerName(getValue())}</span>}),
    helper.accessor("status", {header: t("b2b.payments.status"), cell: ({getValue}) => <DataTableStatusCell color={statusColors[getValue()] || "grey"}>{statusLabels[getValue()] || getValue()}</DataTableStatusCell>}),
    helper.accessor("amount", {header: t("b2b.payments.authorized"), enableSorting: true, cell:({row})=>amount(row.original.amount,row.original.currency_code)}),
    helper.accessor("captured_amount", {header: t("b2b.payments.received"), cell:({row})=>amount(row.original.captured_amount,row.original.currency_code)}),
    helper.accessor("refunded_amount", {header: t("b2b.payments.refunded"), cell:({row})=>amount(row.original.refunded_amount,row.original.currency_code)}),
    helper.accessor("created_at", {header: t("b2b.payments.created"), enableSorting:true, cell:({getValue})=>date(getValue())}),
  ];
  return <PermissionGuard permissions={["payment:read","order:read"]}><RemoteTable title={t("b2b.payments.payments")} description={t("b2b.payments.companyOrderPaymentsAcrossAll")} path="/admin/b2b/payment-overview" prefix="" collection="payments" columns={columns} enableSorting filters={[
    {key:"status",label:t("b2b.payments.status"),type:"select",options:Object.entries(statusLabels).map(([value,text])=>({value,label:text}))},
    {key:"created_at",label:t("b2b.payments.created"),type:"date"},
  ]} navigateTo={row=>`/b2b/orders/${row.order_id}`} emptyState={{heading:t("b2b.payments.noPayments"),description:t("b2b.payments.paymentsForCompanyOrdersWill")}} /></PermissionGuard>;
};
export default Payments;
export const config = defineRouteConfig({label:"b2b.payments.payments",translationNs:"translation",icon:CreditCard,rank:4});
export const handle = {breadcrumb: () => coreLabel("Payments"),permissions:["payment:read","order:read"],seo:()=>({title:coreLabel("Payments")})};
