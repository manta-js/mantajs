import { clearTransferredCart } from "./cart-transfer";
import { starterAdapter } from "./starter";
import "./style.css";
import { createPropositionPanel } from "./propositions";

type Entity = Record<string, any>;
const app = document.querySelector<HTMLDivElement>("#app")!;
const storageKey = (key: string) => import.meta.env.BASE_URL + key;
const read = <T>(key: string, fallback: T): T => {
  try {
    return (
      JSON.parse(sessionStorage.getItem(storageKey(key)) || "null") ?? fallback
    );
  } catch {
    return fallback;
  }
};
let config: Entity,
  token = read<string>("alice-token", ""),
  context = read<string>("context", "personal");
let companies: Entity[] = [],
  products: Entity[] = [],
  addresses: Entity[] = [],
  orders: Entity[] = [],
  cart: Entity | null = null,
  customer: Entity | null = null,
  sharedCarts: Entity[] = [],
  sharedCartCount = 0,
  sharedCartOffset = 0,
  shippingOptions: Entity[] = [],
  shippingOptionId = "",
  couponDraft = "",
  deliveryDraft: Record<string, string> = {};
const sharedCartPageSize = 10;
let cartIds = read<Record<string, string>>("carts", {}),
  addressId = "",
  busy = false,
  loading = true,
  error = "",
  notice = "",
  generation = 0;
const save = () => {
  sessionStorage.setItem(storageKey("context"), JSON.stringify(context));
  sessionStorage.setItem(storageKey("carts"), JSON.stringify(cartIds));
  sessionStorage.setItem(storageKey("alice-token"), JSON.stringify(token));
};
const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const money = (amount: unknown, currency = "eur") =>
  typeof amount === "number"
    ? new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(
        amount,
      )
    : "Non disponible";
const statusLabel = (value: unknown) =>
  ({
    pending: "En attente",
    completed: "Terminée",
    canceled: "Annulée",
    archived: "Archivée",
    authorized: "Paiement autorisé",
    captured: "Paiement enregistré",
    not_paid: "Non payée",
    awaiting: "Paiement en attente",
    partially_captured: "Paiement partiel",
    refunded: "Remboursée",
  })[String(value)] || String(value ?? "");
const company = () => companies.find((c) => c.id === context);
const label = () =>
  context === "personal" ? "Personnel" : company()?.name || "Société";
const base = () =>
  context === "personal"
    ? "/store"
    : `/store/b2b/companies/${encodeURIComponent(context)}`;
class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: Entity,
  ) {
    super(message);
  }
}
async function request(
  path: string,
  method = "GET",
  body?: Entity,
  version = generation,
  extraHeaders?: Record<string, string>,
): Promise<Entity> {
  const response = await fetch(import.meta.env.BASE_URL + "api" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
      ...(config?.publishable_key
        ? { "x-publishable-api-key": config.publishable_key }
        : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const data =
    response.status === 204
      ? {}
      : await response
          .json()
          .catch(() => ({ message: `Réponse HTTP ${response.status}` }));
  if (version !== generation)
    throw new DOMException("Contexte modifié", "AbortError");
  if (!response.ok)
    throw new ApiError(
      data.message || `Erreur HTTP ${response.status}`,
      response.status,
      data,
    );
  return data;
}
const orderPath = () =>
  base() + "/orders" + (context === "personal" ? "?order=-created_at" : "");
const propositionPanel = createPropositionPanel({
  request,
  download: async (path, filename) => {
    const version = generation;
    const response = await fetch(import.meta.env.BASE_URL + "api" + path, {
      headers: {
        "x-publishable-api-key": config.publishable_key,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      cache: "no-store",
    });
    if (!response.ok)
      throw new ApiError(
        "Impossible de télécharger le justificatif",
        response.status,
      );
    const blob = await response.blob();
    if (version !== generation)
      throw new DOMException("Contexte modifié", "AbortError");
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  render: () => render(),
  handle: (action) => handle(action),
  companyId: () => context,
  companyLabel: label,
  cartId: () => cart?.id || "",
  disabled: () => busy || loading,
  onTransferred: (companyId, sourceId) => {
    clearTransferredCart(cartIds, companyId, sourceId);
    if (context === companyId && cart?.id === sourceId) {
      cart = null;
      shippingOptions = [];
      shippingOptionId = "";
      deliveryDraft = {};
    }
    save();
    notice =
      "Votre panier est suivi dans vos devis. Vous pouvez commencer un nouveau panier.";
  },
  onTransferPending: () => {
    notice =
      "Transfert en cours. Réessayez le bouton de devis pour reprendre son suivi ; votre panier est conservé.";
  },
  onConfirmed: async () => {
    orders = (await request(orderPath())).orders || [];
  },
});
async function handle(action: () => Promise<void>) {
  if (busy) return;
  const checkoutForm = document.querySelector<HTMLFormElement>("#checkout");
  if (checkoutForm)
    deliveryDraft = Object.fromEntries(new FormData(checkoutForm)) as Record<
      string,
      string
    >;
  busy = true;
  error = "";
  notice = "";
  render();
  try {
    await action();
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return;
    error = e instanceof Error ? e.message : String(e);
    if (e instanceof ApiError && e.status === 403 && context !== "personal") {
      const access = await request("/store/b2b/me/companies").catch(() => null);
      if (access?.companies?.some((c: Entity) => c.id === context)) return;
      delete cartIds[context];
      cart = null;
      products = [];
      addresses = [];
      orders = [];
      notice =
        "Votre accès à cette société a été retiré. Les autres espaces restent disponibles.";
      companies = companies.filter((c) => c.id !== context);
      context = "personal";
      save();
      await loadContext(false);
    }
  } finally {
    busy = false;
    if (error) loading = false;
    render();
  }
}
async function loadContext(increment = true) {
  if (increment) generation++;
  const version = generation;
  loading = true;
  cart = null;
  products = [];
  addresses = [];
  orders = [];
  addressId = "";
  sharedCarts = [];
  sharedCartCount = 0;
  sharedCartOffset = 0;
  shippingOptions = [];
  shippingOptionId = "";
  couponDraft = "";
  deliveryDraft = {};
  propositionPanel.clear();
  render();
  if (config?.starter?.private && !token) {
    loading = false;
    render();
    return;
  }
  try {
    const suffix = `?region_id=${encodeURIComponent(config.region_id)}&sales_channel_id=${encodeURIComponent(company()?.sales_channel_id || config.sales_channel_id)}&fields=*variants.calculated_price`;
    const [catalog, addr, history] = await Promise.all([
      request(base() + "/products" + suffix, "GET", undefined, version),
      token
        ? request(
            context === "personal"
              ? "/store/customers/me/addresses"
              : base() + "/addresses",
            "GET",
            undefined,
            version,
          )
        : Promise.resolve({ addresses: [] }),
      token
        ? request(orderPath(), "GET", undefined, version)
        : Promise.resolve({ orders: [] }),
      token && context !== "personal" && config?.proposition_demo
        ? propositionPanel.load(version)
        : Promise.resolve(),
    ]);
    products = catalog.products || [];
    addresses = (addr.addresses || []).filter(
      (a: Entity) =>
        !a.kind ||
        a.kind === "shipping" ||
        (a.kind === "billing" &&
          !(addr.addresses || []).some(
            (row: Entity) => row.kind === "shipping",
          )),
    );
    orders = history.orders || [];
    addressId = addresses[0]?.id || "";
    if (token && context !== "personal") await loadSharedCarts(0, version);
    if (cartIds[context])
      try {
        cart = (
          await request(
            base() + "/carts/" + cartIds[context],
            "GET",
            undefined,
            version,
          )
        ).cart;
        if (cart?.completed_at) {
          cart = null;
          delete cartIds[context];
          save();
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) {
          delete cartIds[context];
          save();
        } else throw e;
      }
  } finally {
    if (version === generation) {
      loading = false;
      render();
    }
  }
}
async function refresh() {
  if (token) {
    const [access, profile] = await Promise.all([
      request("/store/b2b/me/companies"),
      request("/store/customers/me"),
    ]);
    companies = access.companies || [];
    customer = profile.customer || null;
    if (context !== "personal" && !company()) {
      delete cartIds[context];
      context = "personal";
      save();
      notice = "Cette société ne vous est plus accessible.";
    }
  }
  const resolved = await request("/store/starter/context");
  companies = resolved.companies || [];
  config.purchase_mode = resolved.mode;
  if (
    resolved.mode !== "personal" &&
    resolved.mode !== "choose" &&
    resolved.mode !== "blocked"
  )
    context = resolved.mode;
  if (resolved.mode === "blocked") {
    products = [];
    orders = [];
    cart = null;
    loading = false;
    render();
    return;
  }
  if (config?.starter?.private && context === "personal")
    context = companies[0]?.id || "personal";
  save();
  await loadContext();
}
async function ensureCart() {
  if (cart) return;
  const result = await request(base() + "/carts", "POST", {
    region_id: config.region_id,
    sales_channel_id: company()?.sales_channel_id || config.sales_channel_id,
    ...(context !== "personal" && addressId ? { address_id: addressId } : {}),
  });
  cart = result.cart;
  cartIds[context] = cart!.id;
  save();
  if (context !== "personal") await loadSharedCarts();
}
async function add(variantId: string) {
  await ensureCart();
  cart = (
    await request(base() + "/carts/" + cart!.id + "/line-items", "POST", {
      variant_id: variantId,
      quantity: 1,
    })
  ).cart;
}
async function loadSharedCarts(
  offset = sharedCartOffset,
  version = generation,
) {
  if (!token || context === "personal") return;
  const result = await request(
    `${base()}/carts?limit=${sharedCartPageSize}&offset=${offset}`,
    "GET",
    undefined,
    version,
  );
  sharedCarts = result.carts || [];
  sharedCartCount = result.count || 0;
  sharedCartOffset = offset;
}
async function selectSharedCart(cartId: string) {
  shippingOptions = [];
  shippingOptionId = "";
  couponDraft = "";
  deliveryDraft = {};
  if (cartId) {
    cart = (await request(`${base()}/carts/${encodeURIComponent(cartId)}`))
      .cart;
    cartIds[context] = cart!.id;
  } else {
    cart = null;
    delete cartIds[context];
  }
  save();
}
async function updateCoupon(code: string, action: "add" | "remove") {
  const value = code.trim();
  if (!value) return;
  await ensureCart();
  const result = await request(
    `${base()}/carts/${cart!.id}/promotions`,
    context === "personal" && action === "remove" ? "DELETE" : "POST",
    { promo_codes: [value], ...(context !== "personal" ? { action } : {}) },
  );
  cart = result.cart;
  couponDraft = "";
  shippingOptions = [];
  notice =
    action === "remove"
      ? `Code ${value} retiré. Le panier a été recalculé.`
      : cart?.promotions?.some((promotion: Entity) => promotion.code === value)
        ? `Code ${value} appliqué. Les remises affichées proviennent de Medusa.`
        : "Ce code ne s’applique pas à ce panier. Les conditions et les remises ont été recalculées par Medusa.";
}
async function prepareDelivery(form: HTMLFormElement) {
  const values = Object.fromEntries(new FormData(form)) as Record<
    string,
    string
  >;
  deliveryDraft = values;
  if (values.address_id) addressId = values.address_id;
  await ensureCart();
  if (context === "personal") {
    const selected = addresses.find((a) => a.id === values.address_id);
    const shipping = selected
      ? Object.fromEntries(
          [
            "first_name",
            "last_name",
            "company",
            "address_1",
            "address_2",
            "city",
            "postal_code",
            "country_code",
            "phone",
          ]
            .filter((k) => selected[k] != null)
            .map((k) => [k, selected[k]]),
        )
      : {
          first_name: values.first_name,
          last_name: values.last_name,
          address_1: values.address_1,
          city: values.city,
          postal_code: values.postal_code,
          country_code: "fr",
        };
    cart = (
      await request(`/store/carts/${cart!.id}`, "POST", {
        email: values.order_email,
        shipping_address: { ...shipping, phone: values.delivery_phone },
        billing_address: shipping,
      })
    ).cart;
  } else {
    cart = (
      await request(base() + "/carts/" + cart!.id, "POST", {
        address_id: values.address_id,
        email: values.order_email,
        shipping_address: { phone: values.delivery_phone },
      })
    ).cart;
  }
  const result = await request(
    context === "personal"
      ? `/store/shipping-options?cart_id=${encodeURIComponent(cart!.id)}`
      : `${base()}/carts/${cart!.id}/shipping-options`,
  );
  shippingOptions = result.shipping_options || [];
  const requestedOption = values.shipping_option_id || shippingOptionId;
  if (
    requestedOption &&
    !shippingOptions.some((option) => option.id === requestedOption)
  ) {
    shippingOptionId = "";
    throw new Error(
      "Ce mode de livraison n’est plus disponible. Choisissez une option proposée puis confirmez à nouveau.",
    );
  }
  shippingOptionId = requestedOption || shippingOptions[0]?.id || "";
  if (!shippingOptionId)
    throw new Error(
      "Aucun mode de livraison disponible pour cette adresse et ce panier.",
    );
  cart = (
    await request(`${base()}/carts/${cart!.id}/shipping-methods`, "POST", {
      option_id: shippingOptionId,
    })
  ).cart;
}
async function checkout(form: HTMLFormElement) {
  await prepareDelivery(form);
  if (context === "personal") {
    const collection = await request("/store/payment-collections", "POST", {
      cart_id: cart!.id,
    });
    await request(
      `/store/payment-collections/${collection.payment_collection.id}/payment-sessions`,
      "POST",
      {
        provider_id: config.default_payment_provider_id || "pp_system_default",
      },
    );
  } else
    await request(base() + "/carts/" + cart!.id + "/payment-sessions", "POST", {
      provider_id: config.default_payment_provider_id || "pp_system_default",
    });
  const result = await request(
    base() + "/carts/" + cart!.id + "/complete",
    "POST",
    {},
  );
  if (result.type === "cart" || !result.order)
    throw new Error(
      result.error?.message ||
        "La commande n’a pas été finalisée. Vérifiez le panier puis réessayez.",
    );
  delete cartIds[context];
  cart = null;
  shippingOptions = [];
  shippingOptionId = "";
  deliveryDraft = {};
  save();
  if (context !== "personal") await loadSharedCarts(0);
  orders = (await request(orderPath())).orders || [];
  notice = `Commande n° ${result.order.display_id || result.order.id} enregistrée dans l’espace ${label()}. Paiement manuel de démonstration.`;
}
function render() {
  app.innerHTML = `<header><a class="brand" href="/" aria-label="Atelier, accueil"><span class="brandmark">A</span>atelier<span class="tag">La boutique de démonstration</span></a><div class="account">${token ? `<span>${esc(customer?.first_name || customer?.email || "Compte client")} <span class="dot"></span></span><button class="quiet" id="logout" ${busy ? "disabled" : ""}>Déconnexion</button>` : "<span>Bienvenue chez Atelier</span>"}</div></header><main id="main"><section class="intro"><div><p class="eyebrow">MEDUSA · COMMERCE PERSONNEL ET PROFESSIONNEL</p><h1>Un compte.<br>Chaque achat à sa place.</h1><p>Retrouvez votre sélection, vos tarifs et vos commandes dans l’espace de votre choix.</p></div><div class="context-card"><label for="context">J’achète pour</label><select id="context" ${busy || loading ? "disabled" : ""}>${!config?.starter?.private && (!config?.starter?.automatic || !companies.length) && config?.purchase_mode !== "blocked" ? `<option value="personal" ${context === "personal" ? "selected" : ""}>Moi · Personnel</option>` : ""}${companies.map((c) => `<option value="${esc(c.id)}" ${context === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select><small>Le contexte est propre à cet onglet. Les paniers d’entreprise sont accessibles à ses membres.</small><button class="quiet" id="refresh" ${busy ? "disabled" : ""}>Actualiser les accès</button></div></section>
 ${!token ? `<form id="login" class="login"><div><strong>Explorer avec Alice</strong><p>Un compte de test pour votre espace personnel et vos deux sociétés.</p></div><label>Email<input name="email" type="email" autocomplete="username" value="${esc(config?.alice?.email)}" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" value="${esc(config?.alice?.password)}" required></label><button ${busy ? "disabled" : ""}>${busy ? "Connexion…" : "Se connecter"}</button></form>` : ""}
 ${error ? `<div role="alert" class="message error">${esc(error)}</div>` : ""}${notice ? `<div role="status" class="message success">${esc(notice)}</div>` : ""}
 <div class="workspace"><section class="catalog"><div class="section-title"><div><p class="eyebrow">LA SÉLECTION</p><h2>Les essentiels</h2></div><span class="badge">${esc(label())}</span></div>${loading ? '<div class="skeleton" aria-label="Chargement du catalogue"></div>' : products.length ? products.map((p) => `<article class="product"><div class="product-art">${p.thumbnail ? `<img src="${esc(p.thumbnail)}" alt="${esc(p.title)}">` : '<div class="object" aria-hidden="true"><span>A</span></div>'}<span class="art-caption">ATELIER / COLLECTION PERMANENTE</span></div><div class="product-body"><p class="eyebrow">${esc(p.subtitle || "La sélection Atelier")}</p><h3>${esc(p.title)}</h3><p>${esc(p.description || "Une pièce essentielle, disponible pour vos achats personnels et professionnels.")}</p>${(p.variants || []).map((v: Entity) => `<div class="variant"><div><span>${esc(v.title === "Default variant" ? "Modèle standard" : v.title)}</span><strong class="price">${money(v.calculated_price?.calculated_amount, v.calculated_price?.currency_code)}</strong></div><button data-add="${esc(v.id)}" ${busy || !v.calculated_price || (company()?.professional && !v.calculated_price?.is_calculated_price_price_list) ? "disabled" : ""}>Ajouter au panier</button></div>`).join("")}</div></article>`).join("") : '<div class="empty">Aucun produit disponible dans cet espace.<button class="quiet" id="retry">Réessayer</button></div>'}</section>
 <aside class="basket"><div class="section-title"><h2>Votre panier</h2><span class="badge">${cart?.items?.length || 0} article(s)</span></div><p class="muted">Espace ${esc(label())}</p>${sharedCartsMarkup()}${loading ? '<div class="skeleton small" aria-label="Chargement du panier"></div>' : cart?.items?.length ? `${cart.items.map((item: Entity) => `<div class="cart-line"><div><strong>${esc(item.product_title || item.title)}</strong><small>${money(item.unit_price, cart!.currency_code)} ${item.is_tax_inclusive ? "TTC" : "HT"} / unité</small></div><div class="line-controls"><label>Quantité<input aria-label="Quantité de ${esc(item.product_title || item.title)}" type="number" min="1" max="999" value="${item.quantity}" data-quantity="${esc(item.id)}" ${busy ? "disabled" : ""}></label><button class="quiet" data-remove="${esc(item.id)}" ${busy ? "disabled" : ""}>Retirer</button></div></div>`).join("")}<dl class="totals"><div><dt>Avant remises TTC</dt><dd>${money(cart.original_total, cart.currency_code)}</dd></div><div><dt>Remises TTC</dt><dd>${money(cart.discount_total, cart.currency_code)}</dd></div>${Number(cart.credit_line_total) ? `<div><dt>Crédits TTC</dt><dd>${money(cart.credit_line_total, cart.currency_code)}</dd></div>` : ""}<div><dt>Dont livraison TTC</dt><dd>${money(cart.shipping_total, cart.currency_code)}</dd></div><div><dt>Dont TVA</dt><dd>${money(cart.tax_total, cart.currency_code)}</dd></div><div class="grand-total"><dt>Total TTC actuel</dt><dd>${money(cart.total, cart.currency_code)}</dd></div></dl>${promotionsMarkup()}<small>La livraison est calculée selon l’adresse et l’option choisies. Les montants affichés proviennent de Medusa.</small>${token || !config?.starter?.private ? checkoutMarkup() : '<p class="message">Connectez vous avec Alice pour commander.</p>'}` : '<div class="empty"><span class="empty-mark">＋</span><h3>Votre sélection commence ici</h3><p>Ajoutez un essentiel au panier de cet espace.</p></div>'}</aside></div>
 ${token && context !== "personal" && config?.proposition_demo ? propositionPanel.markup() : ""}
 <section class="history"><div class="section-title"><div><p class="eyebrow">ESPACE ${esc(label())}</p><h2>Vos commandes</h2></div><button id="history-refresh" class="quiet" ${busy || loading ? "disabled" : ""}>Actualiser</button></div>${!token ? '<p class="muted">Connectez vous pour retrouver vos commandes.</p>' : loading ? '<div class="skeleton small"></div>' : orders.length ? `<div class="orders">${orders.map((o) => `<article><span class="badge">Commande ${esc(o.display_id || o.id)}</span><h3>${money(o.total, o.currency_code)}</h3><p>${o.created_at ? new Date(o.created_at).toLocaleDateString("fr-FR") : ""}</p><small>${esc(statusLabel(o.status))} · ${esc(o.payment_status ? statusLabel(o.payment_status) : "Paiement de démonstration")}</small></article>`).join("")}</div>` : '<p class="muted">Aucune commande dans cet espace. Votre première commande apparaîtra ici.</p>'}</section></main><footer><strong>atelier</strong><span>Démonstration locale · Paiement manuel de test · Aucune somme encaissée</span></footer>`;
  bind();
  propositionPanel.bind();
  starterAdapter({ config, token, context, companies, request, refresh });
}
function sharedCartsMarkup() {
  if (!token || context === "personal") return "";
  const rows = sharedCarts.map((item) =>
    cart && item.id === cart.id ? cart : item,
  );
  const visible =
    cart && !rows.some((item) => item.id === cart!.id) ? [cart, ...rows] : rows;
  return `<div class="shared-carts"><label for="company-cart">Panier de l’entreprise<select id="company-cart" ${busy || loading ? "disabled" : ""}><option value="" ${!cart ? "selected" : ""}>Nouveau panier</option>${visible.map((item) => `<option value="${esc(item.id)}" ${cart?.id === item.id ? "selected" : ""}>${esc(item.id.slice(-8))} · ${money(item.total, item.currency_code)}${item.created_at ? ` · ${new Date(item.created_at).toLocaleDateString("fr-FR")}` : ""}</option>`).join("")}</select></label><small>${sharedCartCount} panier(s) ouverts. Les membres peuvent reprendre un panier existant ou en créer un autre.</small><div class="line-controls"><button type="button" id="shared-carts-prev" class="quiet" ${busy || sharedCartOffset === 0 ? "disabled" : ""}>Précédents</button><span>${sharedCartCount ? sharedCartOffset + 1 : 0} à ${Math.min(sharedCartOffset + sharedCarts.length, sharedCartCount)}</span><button type="button" id="shared-carts-next" class="quiet" ${busy || sharedCartOffset + sharedCartPageSize >= sharedCartCount ? "disabled" : ""}>Suivants</button></div>${cart ? `<button type="button" id="new-company-cart" class="quiet" ${busy ? "disabled" : ""}>Commencer un nouveau panier</button>` : ""}</div>`;
}
function promotionsMarkup() {
  if (!cart?.items?.length) return "";
  const promotions = cart.promotions || [];
  return `<form id="promotion-form"><label for="promotion-code">Code promotionnel<input id="promotion-code" name="code" value="${esc(couponDraft)}" autocomplete="off" required ${busy ? "disabled" : ""}></label><button type="submit" class="quiet" ${busy ? "disabled" : ""}>Appliquer le code</button></form>${promotions.map((promotion: Entity) => `<div class="cart-line"><span>${esc(promotion.code)}${promotion.is_automatic ? " · automatique" : ""}</span>${!promotion.is_automatic && promotion.code ? `<button type="button" class="quiet" data-remove-promotion="${esc(promotion.code)}" ${busy ? "disabled" : ""}>Retirer le code</button>` : ""}</div>`).join("")}`;
}
function checkoutMarkup() {
  const value = (key: string, fallback: string) =>
    esc(deliveryDraft[key] ?? fallback);
  return `<form id="checkout"><h3>Livraison</h3>${true ? `<label>E-mail de la commande<input name="order_email" type="email" value="${value("order_email", cart?.email || customer?.email || "")}" required></label><label>Téléphone de réception<input name="delivery_phone" type="tel" value="${value("delivery_phone", addresses.find((a) => a.id === addressId)?.phone || cart?.shipping_address?.phone || "")}" required></label>` : ""}${addresses.length ? `<label>Adresse de livraison<select name="address_id" id="address">${addresses.map((a) => `<option value="${esc(a.id)}" ${a.id === addressId ? "selected" : ""}>${esc(a.label || a.address_name || a.address_1)} · ${esc(a.city)}</option>`).join("")}</select></label>` : context === "personal" ? `<div class="address-grid"><label>Prénom<input name="first_name" value="${value("first_name", customer?.first_name || "Alice")}" required></label><label>Nom<input name="last_name" value="${value("last_name", customer?.last_name || "Martin")}" required></label></div><label>Adresse<input name="address_1" value="${value("address_1", "12 rue des Ateliers")}" required></label><div class="address-grid"><label>Code postal<input name="postal_code" value="${value("postal_code", "75002")}" required></label><label>Ville<input name="city" value="${value("city", "Paris")}" required></label></div><small>France · adresse fictive de démonstration</small>` : '<p class="message">Aucune adresse de livraison. Ajoutez une adresse dans l’administration marchand.</p>'}<button type="button" id="calculate-delivery" class="quiet" ${busy || (context !== "personal" && !addresses.length) ? "disabled" : ""}>Calculer la livraison</button>${shippingOptions.length ? `<label for="shipping-option">Mode de livraison<select name="shipping_option_id" id="shipping-option" ${busy ? "disabled" : ""}>${shippingOptions.map((option) => `<option value="${esc(option.id)}" ${shippingOptionId === option.id ? "selected" : ""}>${esc(option.name)} · ${money(option.amount ?? option.calculated_price?.calculated_amount, cart?.currency_code)}</option>`).join("")}</select></label>` : "<small>Les options disponibles seront vérifiées à la confirmation.</small>"}<p class="payment-note">Paiement manuel de démonstration. Aucun débit réel. La commande sera enregistrée dans cet espace.</p><button class="checkout-button" ${busy || (context !== "personal" && !addresses.length) ? "disabled" : ""}>${busy ? "Traitement en cours…" : "Confirmer la commande de test"}</button></form>`;
}

function bind() {
  const on = (id: string, event: string, fn: (e: Event) => void) =>
    document.getElementById(id)?.addEventListener(event, fn);
  on("context", "change", (e) => {
    context = (e.target as HTMLSelectElement).value;
    save();
    void handle(() => loadContext());
  });
  on("refresh", "click", () => void handle(refresh));
  on("history-refresh", "click", () => void handle(refresh));
  on("retry", "click", () => void handle(() => loadContext()));
  on("logout", "click", () => {
    generation++;
    token = "";
    customer = null;
    companies = [];
    context = "personal";
    cartIds = {};
    save();
    void handle(() => loadContext());
  });
  on("login", "submit", (e) => {
    e.preventDefault();
    const form = new FormData(e.target as HTMLFormElement);
    void handle(async () => {
      token = (
        await request("/auth/customer/emailpass", "POST", {
          email: form.get("email"),
          password: form.get("password"),
        })
      ).token;
      save();
      if (
        cartIds.personal &&
        !config?.starter?.automatic &&
        !config?.starter?.private
      ) {
        await request(`/store/carts/${cartIds.personal}/customer`, "POST", {});
      }
      await refresh();
    });
  });
  on("address", "change", (e) => {
    addressId = (e.target as HTMLSelectElement).value;
    shippingOptions = [];
    shippingOptionId = "";
  });
  on("shipping-option", "change", (e) => {
    shippingOptionId = (e.target as HTMLSelectElement).value;
  });
  on("company-cart", "change", (e) => {
    const id = (e.target as HTMLSelectElement).value;
    void handle(() => selectSharedCart(id));
  });
  on(
    "new-company-cart",
    "click",
    () => void handle(() => selectSharedCart("")),
  );
  on(
    "shared-carts-prev",
    "click",
    () =>
      void handle(() =>
        loadSharedCarts(Math.max(0, sharedCartOffset - sharedCartPageSize)),
      ),
  );
  on(
    "shared-carts-next",
    "click",
    () =>
      void handle(() => loadSharedCarts(sharedCartOffset + sharedCartPageSize)),
  );
  on("promotion-code", "input", (e) => {
    couponDraft = (e.target as HTMLInputElement).value;
  });
  on("promotion-form", "submit", (e) => {
    e.preventDefault();
    const code = String(
      new FormData(e.target as HTMLFormElement).get("code") || "",
    );
    void handle(() => updateCoupon(code, "add"));
  });
  document
    .querySelectorAll<HTMLButtonElement>("[data-remove-promotion]")
    .forEach((el) => {
      el.onclick = () =>
        void handle(() => updateCoupon(el.dataset.removePromotion!, "remove"));
    });
  on("calculate-delivery", "click", () => {
    const form = document.querySelector<HTMLFormElement>("#checkout");
    if (!form?.reportValidity()) return;
    void handle(async () => {
      await prepareDelivery(form);
      notice =
        "Livraison calculée par Medusa. Vous pouvez choisir une autre option disponible avant de confirmer.";
    });
  });
  on("checkout", "submit", (e) => {
    e.preventDefault();
    void handle(() => checkout(e.target as HTMLFormElement));
  });
  document
    .querySelectorAll<HTMLButtonElement>("[data-add]")
    .forEach(
      (el) => (el.onclick = () => void handle(() => add(el.dataset.add!))),
    );
  document.querySelectorAll<HTMLButtonElement>("[data-remove]").forEach(
    (el) =>
      (el.onclick = () =>
        void handle(async () => {
          cart = (
            await request(
              base() +
                "/carts/" +
                cart!.id +
                "/line-items/" +
                el.dataset.remove,
              "DELETE",
            )
          ).cart;
        })),
  );
  document.querySelectorAll<HTMLInputElement>("[data-quantity]").forEach(
    (el) =>
      (el.onchange = () => {
        if (!el.validity.valid) {
          el.reportValidity();
          return;
        }
        void handle(async () => {
          cart = (
            await request(
              base() +
                "/carts/" +
                cart!.id +
                "/line-items/" +
                el.dataset.quantity,
              "POST",
              { quantity: Number(el.value) },
            )
          ).cart;
        });
      }),
  );
}
async function start() {
  render();
  try {
    config = await request("/demo/config");
    await handle(refresh);
  } catch (e) {
    error = `Impossible de charger la boutique : ${e instanceof Error ? e.message : String(e)}. Vérifiez le serveur local puis actualisez la page.`;
    loading = false;
    render();
  }
}
void start();
