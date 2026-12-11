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
  return (
    <Container>
      <Heading level="h2">{t("b2b.negotiations.items", "Items")}</Heading>
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>{t("b2b.negotiations.item", "Item")}</Table.HeaderCell>
            <Table.HeaderCell>{t("b2b.negotiations.quantity", "Quantity")}</Table.HeaderCell>
            <Table.HeaderCell>{t("b2b.negotiations.unitPrice", "Unit price")}</Table.HeaderCell>
            <Table.HeaderCell>{t("b2b.negotiations.total", "Total")}</Table.HeaderCell>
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
      <div className="mt-4 flex flex-col gap-2">
        <Text>
          {t("b2b.negotiations.subtotal", "Subtotal")}:{" "}
          {money(
            snapshot.item_subtotal ?? snapshot.subtotal,
            snapshot.currency_code,
          )}
        </Text>
        <Text>
          {t("b2b.negotiations.shipping", "Shipping")}: {money(snapshot.shipping_total, snapshot.currency_code)}
        </Text>
        {Number(snapshot.discount_total) > 0 && (
          <Text>
            {t("b2b.negotiations.discount", "Discount")}:{" "}
            {money(-Number(snapshot.discount_total), snapshot.currency_code)}
          </Text>
        )}
        <Text>{t("b2b.negotiations.tax", "Tax")}: {money(snapshot.tax_total, snapshot.currency_code)}</Text>
        <Text weight="plus">
          {t("b2b.negotiations.total", "Total")}: {money(snapshot.total, snapshot.currency_code)}
        </Text>
      </div>
    </Container>
  );
}
