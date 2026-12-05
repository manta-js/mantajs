import { defineRouteConfig } from "@medusajs/admin-sdk";
import {
  Container,
  Heading,
  Text,
  Button,
  Input,
  Label,
  Select,
} from "@medusajs/ui";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

type Band = { min: string; max: string; amount: string };
type Zone = { name: string; countries: string; bands: Band[] };
type Item = { variant_id: string; quantity: string };
const initialZones: Zone[] = [
  {
    name: "France",
    countries: "fr",
    bands: [
      { min: "0", max: "3000", amount: "8.5" },
      { min: "3000", max: "5000", amount: "12" },
    ],
  },
];
async function request(path: string, body?: any, method?: string) {
  const response = await fetch(path, {
    credentials: "include",
    method: method ?? (body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message ?? `Request failed (${response.status}).`);
  }
  return response.status === 204 ? {} : response.json();
}
const api = (path: string, body?: any, method?: string) =>
  request("/admin/weight-shipping/" + path, body, method);
const formatDate = (date: string) => new Date(date).toLocaleString("en-GB");
const WeightShippingPage = () => {
  const [cards, setCards] = useState<any[]>([]),
    [selected, setSelected] = useState(""),
    [versions, setVersions] = useState<any[]>([]),
    [name, setName] = useState("Standard shipping"),
    [tariffCurrency, setTariffCurrency] = useState("eur"),
    [taxInclusive, setTaxInclusive] = useState(false),
    [zones, setZones] = useState<Zone[]>(initialZones),
    [country, setCountry] = useState("fr"),
    [currency, setCurrency] = useState("eur"),
    [items, setItems] = useState<Item[]>([{ variant_id: "", quantity: "1" }]),
    [products, setProducts] = useState<any[]>([]),
    [search, setSearch] = useState(""),
    [quote, setQuote] = useState<any>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const current = cards.find((card) => card.id === selected);
  function loadTariff(tariff: any) {
    setTariffCurrency(tariff.currency_code);
    setTaxInclusive(tariff.is_tax_inclusive);
    setZones(
      tariff.zones.map((zone: any) => ({
        name: zone.name,
        countries: zone.countries.join(", "),
        bands: zone.bands.map((band: any) => ({
          min: String(band.min_weight),
          max: String(band.max_weight),
          amount: String(band.amount),
        })),
      })),
    );
  }
  async function refresh(id = selected, load = false) {
    const result = await api("rate-cards");
    setCards(result.rate_cards);
    if (id) {
      const detail = await api(`rate-cards/${id}`);
      setVersions(detail.versions);
      if (load) {
        setName(detail.rate_card.name);
        const version =
          detail.versions.find(
            (v: any) => v.id === detail.rate_card.active_version_id,
          ) ?? detail.versions[0];
        if (version) loadTariff(version.tariff);
      }
    }
  }
  async function loadProducts() {
    const result = await request(
      `/admin/products?limit=100&fields=id,title,*variants&q=${encodeURIComponent(search)}`,
    );
    setProducts(result.products);
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(async () => {
      await refresh();
      await loadProducts();
    });
  }, []);
  function changeZone(index: number, changes: Partial<Zone>) {
    setZones(
      zones.map((zone, i) => (i === index ? { ...zone, ...changes } : zone)),
    );
  }
  function changeBand(
    zoneIndex: number,
    bandIndex: number,
    changes: Partial<Band>,
  ) {
    changeZone(zoneIndex, {
      bands: zones[zoneIndex].bands.map((band, i) =>
        i === bandIndex ? { ...band, ...changes } : band,
      ),
    });
  }
  function tariff() {
    if (!/^[a-z]{3}$/.test(tariffCurrency))
      throw new Error("Enter a three-letter currency code, such as eur.");
    if (!zones.length) throw new Error("Add at least one zone.");
    const used = new Set<string>();
    return {
      currency_code: tariffCurrency,
      is_tax_inclusive: taxInclusive,
      zones: zones.map((zone) => {
        const countries = zone.countries
          .split(/[\s,;]+/)
          .filter(Boolean)
          .map((code) => code.toLowerCase());
        if (
          !zone.name.trim() ||
          !countries.length ||
          countries.some((code) => !/^[a-z]{2}$/.test(code) || used.has(code))
        )
          throw new Error(
            "Each zone needs a name and unique two-letter country codes.",
          );
        countries.forEach((code) => used.add(code));
        if (new Set(countries).size !== countries.length)
          throw new Error("A country can only appear once.");
        let previous = 0;
        const bands = zone.bands.map((band) => {
          const min = Number(band.min),
            max = Number(band.max),
            amount = Number(band.amount);
          if (
            [band.min, band.max, band.amount].some((value) => !value.trim()) ||
            ![min, max, amount].every(Number.isFinite) ||
            min !== previous ||
            max <= min ||
            amount < 0
          )
            throw new Error(
              "Complete the weight ranges in order, starting at 0 g, without gaps or overlaps, with a nonnegative price.",
            );
          previous = max;
          return { min_weight: min, max_weight: max, amount };
        });
        if (!bands.length) throw new Error("Each zone needs a weight range.");
        return { name: zone.name.trim(), countries, bands };
      }),
    };
  }
  const variantOptions = products.flatMap((product) =>
    (product.variants ?? []).map((variant: any) => ({
      id: variant.id,
      label: `${product.title} · ${variant.title}${variant.sku ? ` · ${variant.sku}` : ""}`,
    })),
  );
  return (
    <Container className="flex flex-col gap-6 p-6">
      <Heading>Weight shipping</Heading>
      <Text>
        Define the countries served and the price of each weight range.
        Published versions are preserved for accepted quotes.
      </Text>
      <section className="flex flex-col gap-4 rounded-lg border p-4">
        <Heading level="h2">Enable calculated shipping</Heading>
        <Text>
          Create and publish a rate card below. In Locations & Shipping, enable
          the Weight provider for your location, then create an option in its
          service zone. Choose calculated pricing and the published rate card in
          the provider options. Medusa saves this association automatically.
        </Text>
        <Link
          className="text-ui-fg-interactive underline"
          to="/settings/locations"
        >
          Configure locations and shipping options
        </Link>
        <Text>
          The service zone determines shipping eligibility. The rate card
          determines the price. Configure both and enter catalog weights in
          grams. A shipping option must be selected explicitly; once attached to
          a cart or draft, its fees are recalculated when items or the
          destination change.
        </Text>
        <Text>
          A published rate card keeps the same currency and tax basis across
          versions. To change either, create another rate card and select its
          shipping option. Prices and weight ranges can change within the
          existing rate card.
        </Text>
      </section>
      {busy && (
        <div
          role="status"
          aria-label="Loading"
          className="h-8 animate-pulse rounded bg-ui-bg-subtle"
        />
      )}
      {error && (
        <Text role="alert" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {notice && <Text role="status">{notice}</Text>}
      <section className="flex flex-col gap-4">
        <Heading level="h2">Rate cards</Heading>
        {!cards.length && (
          <Text>
            No rate cards yet. Define zones and weight ranges, then create your
            first rate card.
          </Text>
        )}
        <Label htmlFor="card">Rate card to edit</Label>
        <Select
          value={selected}
          disabled={busy}
          onValueChange={(id) => {
            setSelected(id);
            setQuote(undefined);
            void run(() => refresh(id, true));
          }}
        >
          <Select.Trigger id="card">
            <Select.Value placeholder="Select a rate card" />
          </Select.Trigger>
          <Select.Content>
            {cards.map((card) => (
              <Select.Item key={card.id} value={card.id}>
                {card.name}
                {card.archived ? "(archived)" : ""}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
        <Label htmlFor="name">Rate card name</Label>
        <Input
          id="name"
          disabled={busy}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="tariff-currency">Rate card currency</Label>
            <Input
              id="tariff-currency"
              disabled={busy}
              maxLength={3}
              placeholder="eur"
              value={tariffCurrency}
              onChange={(e) => setTariffCurrency(e.target.value.toLowerCase())}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="tax-mode">Price basis</Label>
            <Select
              value={taxInclusive ? "inclusive" : "exclusive"}
              disabled={busy}
              onValueChange={(value) => setTaxInclusive(value === "inclusive")}
            >
              <Select.Trigger id="tax-mode">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="exclusive">Tax exclusive</Select.Item>
                <Select.Item value="inclusive">Tax inclusive</Select.Item>
              </Select.Content>
            </Select>
          </div>
        </div>
        {zones.map((zone, zi) => (
          <fieldset
            key={zi}
            disabled={busy}
            className="flex min-w-0 flex-col gap-4 rounded-lg border p-4"
          >
            <legend className="px-2 text-sm">Zone {zi + 1}</legend>
            <Label htmlFor={`zone-name-${zi}`}>Zone name</Label>
            <Input
              id={`zone-name-${zi}`}
              value={zone.name}
              onChange={(e) => changeZone(zi, { name: e.target.value })}
            />
            <Label htmlFor={`zone-countries-${zi}`}>Countries served</Label>
            <Input
              id={`zone-countries-${zi}`}
              placeholder="fr, be, lu"
              value={zone.countries}
              onChange={(e) => changeZone(zi, { countries: e.target.value })}
            />
            <Text size="small">
              Two-letter country codes, separated by commas. A country belongs
              to one zone only.
            </Text>
            {zone.bands.map((band, bi) => (
              <div key={bi} className="grid items-end gap-4 md:grid-cols-4">
                {(
                  [
                    { key: "min", label: "Above (g)" },
                    { key: "max", label: "Up to and including (g)" },
                    {
                      key: "amount",
                      label: `Price (${tariffCurrency.toUpperCase()})`,
                    },
                  ] as const
                ).map((field) => (
                  <div key={field.key} className="flex flex-col gap-2">
                    <Label htmlFor={`band-${zi}-${bi}-${field.key}`}>
                      {field.label}
                    </Label>
                    <Input
                      id={`band-${zi}-${bi}-${field.key}`}
                      type="number"
                      min={0}
                      step="any"
                      value={band[field.key]}
                      onChange={(e) =>
                        changeBand(zi, bi, { [field.key]: e.target.value })
                      }
                    />
                  </div>
                ))}
                <Button
                  variant="secondary"
                  disabled={busy || zone.bands.length === 1}
                  onClick={() =>
                    changeZone(zi, {
                      bands: zone.bands.filter((_, i) => i !== bi),
                    })
                  }
                >
                  Remove weight range {bi + 1}
                </Button>
              </div>
            ))}
            <Text size="small">
              For example, 3,000 g falls in the range ending at 3,000 g. Ranges
              start at 0 g and continue without gaps.
            </Text>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  const last = zone.bands.at(-1)?.max ?? "0";
                  changeZone(zi, {
                    bands: [...zone.bands, { min: last, max: "", amount: "" }],
                  });
                }}
              >
                Add weight range
              </Button>
              <Button
                variant="danger"
                disabled={busy || zones.length === 1}
                onClick={() => setZones(zones.filter((_, i) => i !== zi))}
              >
                Remove zone
              </Button>
            </div>
          </fieldset>
        ))}
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            setZones([
              ...zones,
              {
                name: "",
                countries: "",
                bands: [{ min: "0", max: "", amount: "" }],
              },
            ])
          }
        >
          Add zone
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || !name.trim()}
            onClick={() =>
              void run(async () => {
                const result = await api("rate-cards", {
                  name: name.trim(),
                  ...tariff(),
                });
                setSelected(result.rate_card.id);
                await refresh(result.rate_card.id);
                setNotice(
                  "Rate card created. Publish its version to enable calculations.",
                );
              })
            }
          >
            Create rate card
          </Button>
          <Button
            variant="secondary"
            disabled={busy || !selected || current?.archived}
            onClick={() =>
              void run(async () => {
                await api(`rate-cards/${selected}/versions`, tariff());
                await refresh();
                setNotice(
                  "New version saved. Publish it to apply these rates.",
                );
              })
            }
          >
            Save new version
          </Button>
          <Button
            variant="secondary"
            disabled={busy || !selected || !name.trim()}
            onClick={() =>
              void run(async () => {
                await api(`rate-cards/${selected}`, { name: name.trim() });
                await refresh();
                setNotice("Rate card name updated.");
              })
            }
          >
            Rename rate card
          </Button>
          <Button
            variant="danger"
            disabled={busy || !selected || current?.archived}
            onClick={() =>
              void run(async () => {
                await api(`rate-cards/${selected}`, undefined, "DELETE");
                await refresh();
                setNotice(
                  "Rate card archived. Previously accepted versions are preserved.",
                );
              })
            }
          >
            Archive rate card
          </Button>
        </div>
        {versions.length > 0 && <Heading level="h2">Version history</Heading>}
        {versions.map((version, index) => (
          <div
            key={version.id}
            className="flex flex-wrap items-center gap-4 rounded-lg border p-4"
          >
            <div className="flex flex-1 flex-col gap-2">
              <Text>
                Version {versions.length - index} ·{" "}
                {version.id === current?.active_version_id
                  ? "Active"
                  : version.published_at
                    ? "Published"
                    : "Draft"}
              </Text>
              <Text size="small">
                {version.created_at ? formatDate(version.created_at) : ""} ·{" "}
                {version.tariff.currency_code.toUpperCase()} ·{" "}
                {version.tariff.zones.length} zone(s)
              </Text>
            </div>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => loadTariff(version.tariff)}
            >
              Use these rates
            </Button>
            <Button
              disabled={
                busy ||
                current?.archived ||
                version.id === current?.active_version_id
              }
              onClick={() =>
                void run(async () => {
                  await api(`rate-cards/${selected}/publish`, {
                    version_id: version.id,
                  });
                  await refresh();
                  setQuote(undefined);
                  setNotice(
                    "Version published and activated for future calculations.",
                  );
                })
              }
            >
              Publish and activate
            </Button>
          </div>
        ))}
      </section>
      <section className="flex flex-col gap-4">
        <Heading level="h2">Simulate shipping fees</Heading>
        <Text>
          Select products, quantities and destination. Weight comes from the
          catalog and rates from the active version.
        </Text>
        <Label htmlFor="product-search">Search products</Label>
        <div className="flex gap-2">
          <Input
            id="product-search"
            value={search}
            disabled={busy}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void run(loadProducts)}
          >
            Search
          </Button>
        </div>
        {!variantOptions.length && !busy && (
          <Text>
            No products found. Try another search or add products to the
            catalog.
          </Text>
        )}
        {items.map((item, index) => (
          <div key={index} className="grid items-end gap-4 md:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor={`item-${index}`}>
                Product and variant {index + 1}
              </Label>
              <Select
                value={item.variant_id}
                disabled={busy}
                onValueChange={(id) =>
                  setItems(
                    items.map((line, i) =>
                      i === index ? { ...line, variant_id: id } : line,
                    ),
                  )
                }
              >
                <Select.Trigger id={`item-${index}`}>
                  <Select.Value placeholder="Select a product" />
                </Select.Trigger>
                <Select.Content>
                  {item.variant_id &&
                    !variantOptions.some(
                      (option) => option.id === item.variant_id,
                    ) && (
                      <Select.Item value={item.variant_id}>
                        Previously selected product
                      </Select.Item>
                    )}
                  {variantOptions.map((option) => (
                    <Select.Item key={option.id} value={option.id}>
                      {option.label}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`quantity-${index}`}>Quantity</Label>
              <Input
                id={`quantity-${index}`}
                disabled={busy}
                type="number"
                min={1}
                step={1}
                value={item.quantity}
                onChange={(e) =>
                  setItems(
                    items.map((line, i) =>
                      i === index
                        ? { ...line, quantity: e.target.value }
                        : line,
                    ),
                  )
                }
              />
            </div>
            <Button
              variant="secondary"
              disabled={busy || items.length === 1}
              onClick={() => setItems(items.filter((_, i) => i !== index))}
            >
              Remove product {index + 1}
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            setItems([...items, { variant_id: "", quantity: "1" }])
          }
        >
          Add product
        </Button>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="country">Destination country</Label>
            <Input
              id="country"
              disabled={busy}
              maxLength={2}
              placeholder="fr"
              value={country}
              onChange={(e) => setCountry(e.target.value.toLowerCase())}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="currency">Cart currency</Label>
            <Input
              id="currency"
              disabled={busy}
              maxLength={3}
              placeholder="eur"
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toLowerCase())}
            />
          </div>
        </div>
        <Button
          disabled={
            busy ||
            !selected ||
            current?.archived ||
            items.some(
              (item) =>
                !item.variant_id ||
                !Number.isInteger(Number(item.quantity)) ||
                Number(item.quantity) < 1,
            ) ||
            !/^[a-z]{2}$/.test(country) ||
            !/^[a-z]{3}$/.test(currency)
          }
          onClick={() =>
            void run(async () => {
              setQuote(undefined);
              const result = await api("calculate", {
                rate_card_id: selected,
                country_code: country,
                currency_code: currency,
                items: items.map((item) => ({
                  variant_id: item.variant_id,
                  quantity: Number(item.quantity),
                })),
              });
              setQuote(result.quote);
            })
          }
        >
          Calculate fees
        </Button>
        {quote && (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-lg border p-4"
          >
            <Heading level="h3">
              {new Intl.NumberFormat("en-GB", {
                style: "currency",
                currency: quote.currency_code,
              }).format(quote.amount)}{" "}
              {quote.is_tax_inclusive ? "incl. tax" : "excl. tax"}
            </Heading>
            <Text>
              Total weight:{" "}
              {new Intl.NumberFormat("en-GB").format(quote.weight_grams)} g.
              Destination: {quote.country_code.toUpperCase()}, zone {quote.zone}
              .
            </Text>
            <Text>
              Applied range: above {quote.band.min_weight} g and up to{" "}
              {quote.band.max_weight} g inclusive.
            </Text>
            <Text size="small">
              The simulation uses the active version at the time of calculation.
              Taxes follow your store configuration.
            </Text>
          </div>
        )}
      </section>
    </Container>
  );
};
export default WeightShippingPage;
export const config = defineRouteConfig({ label: "Weight shipping" });
