import { getI18n } from "react-i18next";
import { label } from "../i18n";
import type { Buyer, Approval } from "./types";
export const buyerName = (buyer?: Buyer | null) => [buyer?.first_name, buyer?.last_name].filter(Boolean).join(" ") || label("Unnamed Buyer");
/** Keep the server decimal verbatim: Number/Intl money conversion loses precision. */
export const exactMoney = (amount: string | null | undefined, currency: string) => amount == null ? "—" : `${amount} ${currency.toUpperCase()}`;
export const date = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(getI18n()?.language || "en") : "—";
export const statusLabel = (status: Approval["status"]) => label(({ pending: "Pending", approved: "Approved", rejected: "Rejected", invalidated: "Invalidated" })[status]);
export const statusColor = (status: Approval["status"]) => ({ pending: "orange", approved: "green", rejected: "red", invalidated: "grey" } as const)[status];
