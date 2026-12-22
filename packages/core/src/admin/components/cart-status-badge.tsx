import { StatusBadge } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { cartStatus } from "../lib/cart-status";
import type { Row } from "../lib/api";

const colors = {
  active: "green", abandoned: "grey", held: "orange",
  transferred: "blue", completed: "green", unknown: "grey",
} as const;

export function CartStatusBadge({ cart }: { cart: Row }) {
  const { t } = useTranslation();
  const status = cartStatus(cart);
  return (
    <StatusBadge color={colors[status]}>
      {t(`b2b.cartDetail.${status}`)}
    </StatusBadge>
  );
}
