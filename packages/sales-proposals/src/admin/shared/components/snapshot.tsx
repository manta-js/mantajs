import { useTranslation } from "react-i18next";
import { Container, Heading, Table, Text } from "@medusajs/ui";
import { money, type Row } from "../lib/api";

/** Explicit public commercial fields only. Private notes never enter this component. */
export function CommercialSnapshot({
  snapshot,
}: {
  snapshot: Row | Record<string, any>;
}) {
  const { t } = useTranslation();
  const address = snapshot.shipping_address;
  const destination =
    address &&
    [
      address.address_1,
      address.address_2,
      address.city,
      address.province,
      address.postal_code,
      address.country_code?.toUpperCase(),
    ]
      .filter(Boolean)
      .join(", ");
  const deliveryKnown = Boolean(
    destination && snapshot.shipping_methods?.length,
  );
  const pending = t("b2b.negotiations.atCheckout", "Calculated at checkout");
  return (
    <Container>
      <Heading level="h2">{t("b2b.negotiations.items", "Items")}</Heading>
      <div className="overflow-x-auto">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>
                {t("b2b.negotiations.item", "Item")}
              </Table.HeaderCell>
              <Table.HeaderCell>
                {t("b2b.negotiations.quantity", "Quantity")}
              </Table.HeaderCell>
              <Table.HeaderCell>
                {t("b2b.negotiations.unitPrice", "Unit price")}
              </Table.HeaderCell>
              <Table.HeaderCell>
                {t("b2b.negotiations.total", "Total")}
              </Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {(snapshot.items || []).map((item: Row) => (
              <Table.Row key={item.id || item.variant_id}>
                <Table.Cell>
                  {item.title || item.product_title || item.variant_title}
                </Table.Cell>
                <Table.Cell>{item.quantity}</Table.Cell>
                <Table.Cell>
                  {money(item.unit_price, snapshot.currency_code)}
                </Table.Cell>
                <Table.Cell>
                  {money(item.total ?? item.subtotal, snapshot.currency_code)}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      </div>
      <div className="mt-4 flex flex-col gap-2">
        <Text>
          {t("b2b.negotiations.subtotal", "Subtotal")}:{" "}
          {money(
            snapshot.item_subtotal ?? snapshot.subtotal,
            snapshot.currency_code,
          )}
        </Text>
        <Text>
          {t("b2b.negotiations.shipTo", "Ship to")}:{" "}
          {destination ||
            t("b2b.negotiations.chooseAtCheckout", "Buyer chooses at checkout")}
        </Text>
        <Text>
          {t("b2b.negotiations.shipping", "Shipping")}:{" "}
          {deliveryKnown
            ? money(snapshot.shipping_total, snapshot.currency_code)
            : pending}
        </Text>
        {Number(snapshot.discount_total) > 0 && (
          <Text>
            {t("b2b.negotiations.discount", "Discount")}:{" "}
            {money(-Number(snapshot.discount_total), snapshot.currency_code)}
          </Text>
        )}
        <Text>
          {t("b2b.negotiations.tax", "Tax")}:{" "}
          {destination
            ? money(snapshot.tax_total, snapshot.currency_code)
            : pending}
        </Text>
        <Text weight="plus">
          {deliveryKnown
            ? t("b2b.negotiations.total", "Total")
            : t("b2b.negotiations.estimate", "Estimated total")}
          : {money(snapshot.total, snapshot.currency_code)}
        </Text>
        <Text size="small" className="text-ui-fg-subtle">
          {t(
            "b2b.negotiations.recalculation",
            "Changing delivery at checkout can change shipping, taxes and the total.",
          )}
        </Text>
      </div>
    </Container>
  );
}
