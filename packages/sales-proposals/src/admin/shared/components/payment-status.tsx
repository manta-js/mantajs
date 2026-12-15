import { useTranslation } from "react-i18next";
import { StatusBadge } from "@medusajs/ui";

type Payment = { order_id: string; status: string | null } | null | undefined;
const labels: Record<string, string> = {
  not_paid: "Not paid",
  awaiting: "Awaiting payment",
  captured: "Paid",
  partially_captured: "Partially paid",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
  canceled: "Canceled",
  requires_action: "Requires action",
  authorized: "Authorized",
  partially_authorized: "Partially authorized",
};

/** The badge reports native payment state separately from offer acceptance. */
export function PaymentStatus({ payment }: { payment: Payment }) {
  const { t } = useTranslation();
  if (!payment) return null;
  return (
    <StatusBadge color={payment.status === "captured" ? "green" : ["authorized", "partially_authorized"].includes(payment.status || "") ? "blue" : payment.status === "requires_action" ? "orange" : "grey"}>
      {t("b2b.negotiations.copy.payment", "Payment")}:{" "}
      {payment.status
        ? (labels[payment.status] ? t(`b2b.negotiations.paymentStatuses.${payment.status}`, labels[payment.status]) : t("b2b.negotiations.copy.unavailable", "Unavailable"))
        : t("b2b.negotiations.copy.unavailable", "Unavailable")}
    </StatusBadge>
  );
}
