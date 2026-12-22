type Terms = Record<string, any>;

// Compare the commercial content, ignoring native version counters, row IDs,
// thumbnails and the order in which the graph returns lines.
function commercialTerms(order: Terms) {
  const sorted = (rows: Terms[] = [], project: (row: Terms) => unknown) =>
    (rows ?? []).map((row) => JSON.stringify(project(row))).sort();
  const address = (a: Terms | null) =>
    a && [
      a.company,
      a.first_name,
      a.last_name,
      a.address_1,
      a.address_2,
      a.city,
      a.province,
      a.postal_code,
      a.country_code,
      a.phone,
    ];
  const adjustments = (row: Terms) =>
    sorted(row.adjustments, (a) => [a.code, Number(a.amount)]);
  return JSON.stringify([
    order.currency_code,
    order.customer_id,
    order.email,
    address(order.shipping_address),
    address(order.billing_address),
    sorted(order.items, (i) => [
      i.variant_id,
      i.title,
      i.subtitle,
      Number(i.quantity),
      Number(i.unit_price),
      adjustments(i),
    ]),
    sorted(order.promotions, (p) => p.code ?? p.id),
    sorted(order.shipping_methods, (m) => [
      m.shipping_option_id,
      m.name,
      Number(m.amount),
      adjustments(m),
    ]),
    ...["discount_total", "shipping_total", "tax_total", "total"].map((k) =>
      Number(order[k] ?? 0),
    ),
  ]);
}

export function changedTerms(published: Terms, draft: Terms) {
  return commercialTerms(published) !== commercialTerms(draft);
}
