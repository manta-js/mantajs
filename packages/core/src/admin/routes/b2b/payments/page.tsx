import { DataTableStatusCell } from "../../../components/native-table-status-cell";
import { coreLabel } from "../../../i18n/core-labels";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { CreditCard } from "@medusajs/icons";
import { createDataTableColumnHelper } from "@medusajs/ui";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RemoteTable } from "../../../components/table";
import { date, type Row } from "../../../lib/api";

const statusLabels: Record<string, [string,string]> = {
  authorized: ["Authorized", "Autorisé"], partially_captured: ["Partially captured", "Partiellement capturé"], captured: ["Captured", "Capturé"],
  partially_refunded: ["Partially refunded", "Partiellement remboursé"], refunded: ["Refunded", "Remboursé"], canceled: ["Canceled", "Annulé"],
};
const statusColors: Record<string, "green" | "orange" | "red"> = { authorized: "orange", partially_captured: "orange", captured: "green", partially_refunded: "orange", refunded: "red", canceled: "red" };
const helper = createDataTableColumnHelper<Row>();
const Payments = () => {
  const { i18n } = useTranslation();
  const fr = i18n.language.startsWith("fr");
  const label = (en: string, french: string) => fr ? french : en;
  const amount = (value: string, currency: string) => new Intl.NumberFormat(fr ? "fr-FR" : "en-GB", {style: "currency", currency}).format(Number(value));
  const providerName = (id: string) => {
    if (id.startsWith("pp_bank-transfer_")) return label("Bank transfer", "Virement bancaire");
    const name = id.startsWith("pp_") ? id.split("_")[1] : id;
    return name.replaceAll("-", " ").replace(/\b\w/g, value => value.toUpperCase());
  };
  const columns = [
    helper.accessor("order_display_id", { header: label("Order", "Commande"), cell: ({row}) => <Link className="font-medium hover:underline" to={`/b2b/orders/${row.original.order_id}`}>#{row.original.order_display_id}</Link> }),
    helper.accessor("company_name", {header: label("Company", "Entreprise"), cell: ({row}) => <span className="block max-w-48 truncate" title={row.original.company_name}>{row.original.company_name || label("Deleted company", "Entreprise supprimée")}</span>}),
    helper.accessor("provider_id", {header: label("Payment method", "Moyen de paiement"), cell: ({getValue}) => <span title={getValue()}>{providerName(getValue())}</span>}),
    helper.accessor("status", {header: label("Status", "Statut"), cell: ({getValue}) => <DataTableStatusCell color={statusColors[getValue()] || "grey"}>{statusLabels[getValue()]?.[fr?1:0] || getValue()}</DataTableStatusCell>}),
    helper.accessor("amount", {header: label("Authorized", "Autorisé"), enableSorting: true, cell:({row})=>amount(row.original.amount,row.original.currency_code)}),
    helper.accessor("captured_amount", {header: label("Received", "Reçu"), cell:({row})=>amount(row.original.captured_amount,row.original.currency_code)}),
    helper.accessor("refunded_amount", {header: label("Refunded", "Remboursé"), cell:({row})=>amount(row.original.refunded_amount,row.original.currency_code)}),
    helper.accessor("created_at", {header: label("Created", "Créé le"), enableSorting:true, cell:({getValue})=>date(getValue())}),
  ];
  return <PermissionGuard permissions={["payment:read","order:read"]}><RemoteTable title={label("Payments", "Paiements")} description={label("Company order payments across all payment methods. Received amounts reflect recorded payments. Transfer proofs are tracked under Bank transfer.","Paiements des commandes entreprise, tous moyens de paiement. Les montants reçus correspondent aux encaissements enregistrés. Les justificatifs sont suivis dans Virement bancaire.")} path="/admin/b2b/payment-overview" prefix="" collection="payments" columns={columns} enableSorting filters={[
    {key:"status",label:label("Status","Statut"),type:"select",options:Object.entries(statusLabels).map(([value,text])=>({value,label:text[fr?1:0]}))},
    {key:"created_at",label:label("Created","Créé le"),type:"date"},
  ]} navigateTo={row=>`/b2b/orders/${row.order_id}`} emptyState={{heading:label("No payments","Aucun paiement"),description:label("Payments for company orders will appear here.","Les paiements des commandes entreprise apparaîtront ici.")}} /></PermissionGuard>;
};
export default Payments;
export const config = defineRouteConfig({label:"Payments",icon:CreditCard,rank:4});
export const handle = {breadcrumb: () => coreLabel("Payments"),permissions:["payment:read","order:read"],seo:()=>({title:"Payments"})};
