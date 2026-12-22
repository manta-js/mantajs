import { useDate } from "@medusajs/dashboard/hooks";
import { Image as ImageIcon } from "@medusajs/icons";
import { Container, Divider, Drawer, Heading, Text } from "@medusajs/ui";
import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { money, type Row } from "../lib/api";

function Thumbnail({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  // A local file provider may have recorded the internal origin before deployment.
  const url = src?.replace(
    /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/static\//i,
    "/static/",
  );
  return (
    <div className="bg-ui-bg-component border-ui-border-base flex h-8 w-6 shrink-0 items-center justify-center overflow-hidden rounded border">
      {url && !failed ? (
        <img
          src={url}
          alt=""
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <ImageIcon className="text-ui-fg-muted" />
      )}
    </div>
  );
}

function addressLines(address?: Record<string, string>) {
  if (!address) return "";
  return [
    [address.first_name, address.last_name].filter(Boolean).join(" "),
    address.company,
    address.address_1,
    address.address_2,
    [address.postal_code, address.city, address.province]
      .filter(Boolean)
      .join(" "),
    address.country_code?.toUpperCase(),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Only the terms recorded at transfer or publication. Never fetch the current draft. */
export function RevisionDrawer({
  version,
  entry,
  onClose,
}: {
  version?: number;
  entry: Row;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { getFullDate } = useDate();
  const order = entry.snapshot;
  const amount = (value: unknown) =>
    order?.currency_code && typeof value === "number" && Number.isFinite(value)
      ? money(value, order.currency_code)
      : "—";
  const shipping = addressLines(order?.shipping_address);
  const billing = addressLines(order?.billing_address);
  const methods = order?.shipping_methods ?? [];
  const deliveryKnown = Boolean(shipping && methods.length);
  const pending = t("b2b.negotiations.atCheckout", "Calculated at checkout");
  const items: Row[] = Array.isArray(order?.items) ? order.items : [];
  const count = items.reduce((sum, item) => sum + Number(item.quantity), 0);
  const cost = (label: string, value: string, strong = false) => (
    <div
      className={
        strong
          ? "flex items-center justify-between gap-x-4"
          : "flex items-center justify-between gap-x-4 text-ui-fg-subtle"
      }
    >
      <Text size="small" leading="compact" weight={strong ? "plus" : "regular"}>
        {label}
      </Text>
      <Text
        size="small"
        leading="compact"
        weight={strong ? "plus" : "regular"}
        className="min-w-0 text-right [overflow-wrap:anywhere]"
      >
        {value}
      </Text>
    </div>
  );
  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Drawer.Content style={{ maxWidth: "min(880px, calc(100vw - 16px))" }}>
        <Drawer.Header>
          <Drawer.Title>
            {entry.action === "transferred"
              ? t("b2b.negotiations.events.originalCart", "Original cart")
              : t("b2b.negotiations.version", "Version") +
                " " +
                (version ?? "—")}
          </Drawer.Title>
          {entry.created_at && (
            <Drawer.Description>
              {getFullDate({
                date: String(entry.created_at),
                includeTime: true,
              })}
            </Drawer.Description>
          )}
        </Drawer.Header>
        <Drawer.Body className="bg-ui-bg-subtle overflow-y-auto p-4">
          {!items.length ? (
            <Text className="px-6 py-4" role="alert">
              {t(
                "b2b.negotiations.missingPublication",
                "Published revision unavailable",
              )}
            </Text>
          ) : (
            <>
              <Container className="overflow-hidden p-0">
                <div className="flex items-center justify-between gap-x-4 px-6 py-4">
                  <Heading>{t("fields.summary", "Summary")}</Heading>
                </div>
                {items.map((item, index) => (
                  <Fragment key={item.id || item.variant_id || index}>
                    <Divider variant="dashed" />
                    <div
                      className="grid items-center gap-x-4 gap-y-3 px-6 py-4 text-ui-fg-subtle"
                      style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 19rem), 1fr))" }}
                    >
                      <div className="flex min-w-0 items-center gap-x-4">
                        <Thumbnail src={item.thumbnail} />
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          <div className="flex flex-wrap items-center gap-x-1">
                            <Text size="small" weight="plus" leading="compact">
                              {item.product_title || item.title || "—"}
                            </Text>
                            {(item.variant_title || item.subtitle) && (
                              <Text
                                size="small"
                                leading="compact"
                                className="text-ui-fg-subtle"
                              >
                                ({item.variant_title || item.subtitle})
                              </Text>
                            )}
                          </div>
                          <Text
                            size="small"
                            leading="compact"
                            className="text-ui-fg-subtle"
                          >
                            {item.variant_sku}
                          </Text>
                        </div>
                      </div>
                      <div className="text-ui-fg-subtle grid min-w-0 grid-cols-3 items-center gap-3 text-right [overflow-wrap:anywhere]">
                        <Text size="small">{amount(item.unit_price)}</Text>
                        <Text size="small">
                          {item.quantity != null ? item.quantity + "x" : "—"}
                        </Text>
                        <Text size="small">
                          {amount(item.subtotal ?? item.total)}
                        </Text>
                      </div>
                    </div>
                  </Fragment>
                ))}
                <Divider variant="dashed" />
                <div className="flex flex-col gap-y-2 px-6 py-4">
                  <div className="text-ui-fg-subtle grid grid-cols-3 items-center gap-x-4 [overflow-wrap:anywhere]">
                    <Text size="small" leading="compact">
                      {t("b2b.negotiations.subtotal", "Subtotal")}
                    </Text>
                    <Text size="small" leading="compact" className="text-right">
                      {Number.isFinite(count) &&
                        t("mantaDraft.items", "{{count}} items", { count })}
                    </Text>
                    <Text size="small" leading="compact" className="text-right">
                      {amount(order.item_subtotal ?? order.subtotal)}
                    </Text>
                  </div>
                  {cost(
                    t("b2b.negotiations.shipping", "Shipping"),
                    deliveryKnown
                      ? amount(order.shipping_subtotal ?? order.shipping_total)
                      : pending,
                  )}
                  {order.discount_total != null &&
                    cost(
                      t("b2b.negotiations.discount", "Discount"),
                      amount(order.discount_total),
                    )}
                  {order.credit_line_total > 0 &&
                    cost(
                      t("b2b.negotiations.credit", "Credit"),
                      amount(-order.credit_line_total),
                    )}
                  {cost(
                    t("b2b.negotiations.tax", "Tax"),
                    shipping
                      ? order.tax_total === 0
                        ? "-"
                        : amount(order.tax_total)
                      : pending,
                  )}
                  {cost(
                    deliveryKnown
                      ? t("b2b.negotiations.total", "Total")
                      : t("b2b.negotiations.estimate", "Estimated total"),
                    amount(order.total),
                    true,
                  )}
                </div>
              </Container>
              <Container className="mt-4 px-6 py-4">
                <Heading level="h2">
                  {t("b2b.negotiations.shipTo", "Ship to")}
                </Heading>
                <Text
                  size="small"
                  className="text-ui-fg-subtle mt-2 whitespace-pre-line break-words"
                >
                  {shipping ||
                    t(
                      "b2b.negotiations.chooseAtCheckout",
                      "Buyer chooses at checkout",
                    )}
                </Text>
                {methods.map((method: Row) => (
                  <Text key={method.id} size="small">
                    {method.name}
                  </Text>
                ))}
              </Container>
              {billing && (
                <Container className="mt-4 px-6 py-4">
                  <Heading level="h2">
                    {t("b2b.negotiations.billingAddress", "Billing address")}
                  </Heading>
                  <Text
                    size="small"
                    className="text-ui-fg-subtle mt-2 whitespace-pre-line break-words"
                  >
                    {billing === shipping
                      ? t(
                          "b2b.negotiations.sameAddress",
                          "Same as shipping address",
                        )
                      : billing}
                  </Text>
                </Container>
              )}
            </>
          )}
        </Drawer.Body>
      </Drawer.Content>
    </Drawer>
  );
}
