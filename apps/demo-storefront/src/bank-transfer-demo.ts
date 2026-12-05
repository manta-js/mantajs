import "./style.css";
import "./bank-transfer-demo.css";
type Row = Record<string, any>;
const app = document.querySelector<HTMLDivElement>("#app")!;
const read = (key: string) => sessionStorage.getItem(`bank-demo:${key}`) || "";
let token = read("token"),
  cartId = read("cart"),
  orderId = read("order");
let config: Row = {},
  customer: Row | null = null,
  product: Row | null = null;
let cart: Row | null = null,
  order: Row | null = null,
  bankState: Row | null = null;
let settings: Row = {},
  proofs: Row[] = [];
let busy = false,
  loading = true,
  error = "",
  notice = "",
  generation = 0;
let address: Row = {
  first_name: "Alice",
  last_name: "Demo",
  address_1: "12 rue des Ateliers",
  postal_code: "75002",
  city: "Paris",
  country_code: "fr",
  quantity: "1",
};
const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
const money = (value: unknown, currency = "eur") =>
  typeof value === "number"
    ? new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(
        value,
      )
    : "Non disponible";
const save = () => {
  for (const [name, value] of Object.entries({
    token,
    cart: cartId,
    order: orderId,
  }))
    sessionStorage.setItem(`bank-demo:${name}`, value);
};
class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
async function request(
  path: string,
  method = "GET",
  body?: Row,
  version = generation,
): Promise<Row> {
  const response = await fetch("/api" + path, {
    method,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(config.publishable_key
        ? { "x-publishable-api-key": config.publishable_key }
        : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result =
    response.status === 204
      ? {}
      : await response
          .json()
          .catch(() => ({ message: `Réponse HTTP ${response.status}` }));
  if (version !== generation)
    throw new DOMException("Session modifiée", "AbortError");
  if (!response.ok)
    throw new ApiError(
      result.message || `Erreur HTTP ${response.status}`,
      response.status,
    );
  return result;
}
const bankBase = () =>
  orderId
    ? `/store/bank-transfers/orders/${encodeURIComponent(orderId)}`
    : `/store/bank-transfers/carts/${encodeURIComponent(cartId)}`;
async function loadBank() {
  if (!cartId && !orderId) return;
  const data = await request(bankBase());
  cart = data.cart || cart;
  order = data.order || order;
  if (data.order?.id) {
    orderId = data.order.id;
    save();
  }
  bankState = data.bank_transfer || null;
  proofs = data.proofs || [];
  if (data.bank_transfer_settings) settings = data.bank_transfer_settings;
}
async function initialize() {
  const version = generation;
  loading = true;
  error = "";
  render();
  try {
    config = await request("/demo/config", "GET", undefined, version);
    const products = await request(
      `/store/products?region_id=${encodeURIComponent(config.region_id)}&id=${encodeURIComponent(config.product_id)}&fields=*variants.calculated_price`,
      "GET",
      undefined,
      version,
    );
    product =
      products.products?.find((p: Row) => p.id === config.product_id) ||
      products.products?.[0] ||
      null;
    if (token) {
      customer = (
        await request("/store/customers/me", "GET", undefined, version)
      ).customer;
      settings =
        (
          await request(
            "/store/bank-transfer-settings",
            "GET",
            undefined,
            version,
          )
        ).bank_transfer_settings || {};
      await loadBank();
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return;
    error = (e as Error).message;
    if (e instanceof ApiError && e.status === 401) {
      token = "";
      customer = null;
      cartId = "";
      orderId = "";
      save();
    }
  } finally {
    if (version === generation) {
      loading = false;
      render();
    }
  }
}
async function handle(job: () => Promise<void>) {
  if (busy || loading) return;
  const version = generation;
  busy = true;
  error = "";
  notice = "";
  render();
  try {
    await job();
  } catch (e) {
    if (
      version === generation &&
      !(e instanceof DOMException && e.name === "AbortError")
    )
      error = (e as Error).message;
  } finally {
    if (version === generation) {
      busy = false;
      render();
    }
  }
}
async function prepareCart(values: Row) {
  address = { ...address, ...values };
  const quantity = Number(values.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999)
    throw new Error("Choisissez une quantité de 1 à 999.");
  if (!cartId) {
    cart = (
      await request("/store/carts", "POST", {
        region_id: config.region_id,
        sales_channel_id: config.sales_channel_id,
      })
    ).cart;
    cartId = cart!.id;
    save();
  }
  const line = cart?.items?.find(
    (i: Row) => i.variant_id === config.variant_id,
  );
  cart = (
    await request(
      `/store/carts/${cartId}/line-items${line ? `/${line.id}` : ""}`,
      "POST",
      line ? { quantity } : { variant_id: config.variant_id, quantity },
    )
  ).cart;
  const destination = Object.fromEntries(
    [
      "first_name",
      "last_name",
      "address_1",
      "postal_code",
      "city",
      "country_code",
    ].map((key) => [key, String(values[key] || "").trim()]),
  );
  cart = (
    await request(`/store/carts/${cartId}`, "POST", {
      email: customer?.email,
      shipping_address: destination,
      billing_address: destination,
    })
  ).cart;
  const options =
    (
      await request(
        `/store/shipping-options?cart_id=${encodeURIComponent(cartId)}`,
      )
    ).shipping_options || [];
  const shipping =
    options.find((o: Row) => o.id === config.shipping_option_id) || options[0];
  if (!shipping)
    throw new Error("Aucune livraison n’est disponible pour cette adresse.");
  cart = (
    await request(`/store/carts/${cartId}/shipping-methods`, "POST", {
      option_id: shipping.id,
    })
  ).cart;
  await request(`${bankBase()}/payment-session`, "POST", {
    provider_id: config.bank_provider_id || "pp_bank-transfer_bank",
  });
  await loadBank();
  notice = "Panier prêt. Consultez les instructions du virement.";
}
async function fileBase64(file: File) {
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Le justificatif dépasse 5 Mo.");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error("Impossible de lire le justificatif."));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(file);
  });
}
async function downloadProof(id: string, filename: string) {
  const version = generation;
  const response = await fetch(
    `/api${bankBase()}/proof/${encodeURIComponent(id)}/download`,
    {
      cache: "no-store",
      headers: {
        "x-publishable-api-key": config.publishable_key,
        Authorization: `Bearer ${token}`,
      },
    },
  );
  if (!response.ok)
    throw new Error("Impossible de télécharger le justificatif.");
  const blob = await response.blob();
  if (version !== generation) return;
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function proofMarkup() {
  const canUpload = !orderId || bankState?.status === "rejected";
  const instructions = bankState?.instructions || settings.instructions;
  return `<section class="bank-payment" aria-labelledby="bank-payment-title"><h3 id="bank-payment-title">Instructions de virement</h3>${instructions ? `<p class="bank-instructions">${esc(instructions)}</p>` : `<p>Le marchand vous transmettra ses coordonnées de réception.</p>`}<p>Référence à indiquer : ${esc(bankState?.reference || settings.reference || (order || cart)?.display_id || orderId || cartId)}</p><p class="muted">Aucune coordonnée bancaire personnelle ne vous est demandée.</p>${proofs.map((proof) => `<div class="bank-proof"><span>${esc(proof.filename)} · Justificatif transmis</span><button type="button" class="quiet" data-bank-proof-download="${esc(proof.id)}" data-filename="${esc(proof.filename)}" ${busy ? "disabled" : ""}>Télécharger le justificatif</button></div>`).join("")}${canUpload ? `<label for="bank-proof-file">Justificatif ${settings.proof_required ? "obligatoire" : "facultatif"}<input id="bank-proof-file" type="file" accept="application/pdf,image/png,image/jpeg" ${busy ? "disabled" : ""}></label><small>PDF, PNG ou JPEG · 5 Mo maximum. La pièce reste privée.</small><button type="button" class="quiet" id="bank-proof-upload" ${busy ? "disabled" : ""}>Transmettre le justificatif</button>` : ""}<p class="muted">Un justificatif et son acceptation ne valent pas réception des fonds.</p></section>`;
}
function render() {
  const resource = order || cart;
  const currency = resource?.currency_code || "eur";
  const totals = bankState?.totals || {};
  const missingProof = !!settings.proof_required && !proofs.length;
  const variant = product?.variants?.find(
    (v: Row) => v.id === config.variant_id,
  );
  const fields = [
    ["first_name", "Prénom"],
    ["last_name", "Nom"],
    ["address_1", "Adresse"],
    ["postal_code", "Code postal"],
    ["city", "Ville"],
  ];
  app.innerHTML = `<header><a class="brand" href="/bank-transfer.html"><span class="brandmark">A</span>atelier<span class="tag">La démonstration du virement</span></a><div class="account">${customer ? `<span>${esc(customer.first_name || "Alice")}</span><button class="quiet" id="bank-logout" ${busy || loading ? "disabled" : ""}>Déconnexion</button>` : `<span>Votre espace personnel</span>`}</div></header><main id="main"><section class="intro bank-intro"><div><p class="eyebrow">PAIEMENT PAR VIREMENT</p><h1>Votre commande.<br>Un règlement à suivre.</h1><p>Préparez votre panier, transmettez votre justificatif et retrouvez le suivi des fonds reçus.</p></div><div class="context-card"><strong>Trois étapes visibles</strong><p>Panier préparé · Commande confirmée · Fonds reçus</p><small>Démonstration locale. Aucun virement réel ne doit être effectué.</small></div></section>
    ${error ? `<div class="message error" role="alert">${esc(error)}</div>` : ""}${notice ? `<div class="message" role="status">${esc(notice)}</div>` : ""}
    ${
      loading
        ? `<div class="skeleton" aria-label="Chargement de la boutique"></div>`
        : !customer
          ? `<form id="bank-login" class="login"><div><strong>Explorer avec Alice</strong><p>Connectez vous pour préparer une commande personnelle et transmettre une pièce privée.</p></div><label>Email<input name="email" type="email" autocomplete="username" required value="${esc(config.alice?.email)}"></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required value="${esc(config.alice?.password)}"></label><button type="submit" ${busy ? "disabled" : ""}>Se connecter</button></form>`
          : `<div class="bank-workspace"><section class="bank-card"><div class="section-title"><div><p class="eyebrow">VOTRE SÉLECTION</p><h2>${orderId ? "Commande enregistrée" : "Préparer votre panier"}</h2></div>${orderId ? `<span class="badge">Commande ${esc(order?.display_id || orderId.slice(-8))}</span>` : ""}</div>${orderId ? `<p>Votre engagement est enregistré. Le paiement reste suivi séparément.</p>` : `<form id="bank-prepare-cart" class="bank-form"><div class="bank-product"><div class="bank-product-mark" aria-hidden="true">A</div><div><h3>${esc(product?.title || "Votre article")}</h3><p>${esc(variant?.title || "")}</p>${typeof variant?.calculated_price?.calculated_amount === "number" ? `<strong>${money(variant.calculated_price.calculated_amount, variant.calculated_price.currency_code)}</strong>` : ""}</div></div><label for="bank-quantity">Quantité<input id="bank-quantity" name="quantity" type="number" min="1" max="999" required value="${esc(address.quantity)}" ${busy ? "disabled" : ""}></label><h3>Adresse de livraison</h3><div class="bank-address-fields">${fields.map(([key, label]) => `<label for="bank-${key}">${label}<input id="bank-${key}" name="${key}" required value="${esc(address[key])}" ${busy ? "disabled" : ""}></label>`).join("")}<label for="bank-country">Pays<select id="bank-country" name="country_code" ${busy ? "disabled" : ""}><option value="fr" ${address.country_code === "fr" ? "selected" : ""}>France</option></select></label></div><button type="submit" ${busy ? "disabled" : ""}>${busy ? "Préparation…" : "Préparer mon panier"}</button></form>`}${resource?.items?.length ? `<div class="bank-lines">${resource.items.map((line: Row) => `<div><span>${esc(line.quantity)} × ${esc(line.product_title || line.title)}</span><strong>${money(line.total, currency)}</strong></div>`).join("")}</div><dl class="totals"><div><dt>Dont livraison TTC</dt><dd>${money(resource.shipping_total, currency)}</dd></div><div><dt>Dont TVA</dt><dd>${money(resource.tax_total, currency)}</dd></div><div class="grand-total"><dt>Total TTC</dt><dd data-bank-total>${money(resource.total, currency)}</dd></div></dl>` : ""}${orderId ? `<button type="button" class="quiet" id="bank-new-cart" ${busy ? "disabled" : ""}>Préparer une nouvelle commande</button>` : ""}</section>
    <aside class="bank-card">${resource ? `${orderId ? `<div class="section-title"><h2>Suivi du virement</h2><button id="bank-refresh-order" type="button" class="quiet" ${busy ? "disabled" : ""}>Actualiser</button></div><div class="message" role="status" data-bank-order-status><strong>${esc(bankState?.message || "Commande confirmée — virement attendu")}</strong></div><dl class="totals"><div><dt>Fonds enregistrés</dt><dd data-bank-paid>${money(totals.paid, currency)}</dd></div><div class="grand-total"><dt>Restant à recevoir</dt><dd data-bank-remaining>${money(totals.remaining, currency)}</dd></div></dl>` : `<h2>Régler par virement</h2>`}${settings.enabled === false && !orderId ? `<p class="message">Le marchand ne propose pas le virement actuellement.</p>` : `${proofMarkup()}${!orderId ? `<p>En confirmant, vous créez votre commande. Elle reste en attente du règlement.</p><button id="bank-confirm-order" type="button" ${busy || missingProof ? "disabled" : ""}>${busy ? "Confirmation…" : "Confirmer ma commande par virement"}</button>${missingProof ? `<small>Transmettez le justificatif demandé pour continuer.</small>` : ""}` : ""}`}` : `<div class="empty"><h2>Votre règlement à sa place</h2><p>Préparez le panier pour connaître son montant et consulter les instructions du marchand.</p></div>`}</aside></div>`
    }
    </main><footer><strong>atelier</strong><span>Démonstration locale · Aucun mouvement bancaire réel</span><a href="http://127.0.0.1:9101/app/bank-transfers" target="_blank" rel="noopener">Suivi marchand des virements ↗</a></footer>`;
  bind();
}
function bind() {
  document
    .querySelector<HTMLFormElement>("#bank-login")
    ?.addEventListener("submit", (e) => {
      e.preventDefault();
      const values = Object.fromEntries(
        new FormData(e.currentTarget as HTMLFormElement),
      );
      void handle(async () => {
        const auth = await request("/auth/customer/emailpass", "POST", {
          email: values.email,
          password: values.password,
        });
        token = auth.token;
        save();
        customer = (await request("/store/customers/me")).customer;
        settings = (await request("/store/bank-transfer-settings"))
          .bank_transfer_settings;
        if (cartId || orderId) await loadBank();
      });
    });
  document.querySelector("#bank-logout")?.addEventListener("click", () => {
    generation++;
    token = "";
    customer = null;
    cartId = "";
    orderId = "";
    cart = null;
    order = null;
    bankState = null;
    proofs = [];
    error = "";
    notice = "";
    save();
    render();
  });
  document
    .querySelector<HTMLFormElement>("#bank-prepare-cart")
    ?.addEventListener("submit", (e) => {
      e.preventDefault();
      const values = Object.fromEntries(
        new FormData(e.currentTarget as HTMLFormElement),
      );
      void handle(() => prepareCart(values));
    });
  document
    .querySelector("#bank-proof-upload")
    ?.addEventListener("click", () => {
      const file =
        document.querySelector<HTMLInputElement>("#bank-proof-file")
          ?.files?.[0];
      void handle(async () => {
        if (!file)
          throw new Error("Sélectionnez le justificatif à transmettre.");
        const content_base64 = await fileBase64(file);
        await request(`${bankBase()}/proof`, "POST", {
          filename: file.name,
          content_base64,
        });
        await loadBank();
        notice = "Votre justificatif a été transmis au marchand.";
      });
    });
  document
    .querySelectorAll<HTMLButtonElement>("[data-bank-proof-download]")
    .forEach((button) =>
      button.addEventListener(
        "click",
        () =>
          void handle(() =>
            downloadProof(
              button.dataset.bankProofDownload!,
              button.dataset.filename || "justificatif",
            ),
          ),
      ),
    );
  document.querySelector("#bank-confirm-order")?.addEventListener(
    "click",
    () =>
      void handle(async () => {
        const result = await request(
          `/store/carts/${cartId}/complete`,
          "POST",
          {},
        );
        if (result.type !== "order" || !result.order?.id)
          throw new Error(
            result.error?.message ||
              "La commande n’a pas été confirmée. Actualisez le panier et réessayez.",
          );
        orderId = result.order.id;
        order = result.order;
        save();
        await loadBank();
        notice =
          "Votre commande est créée. Le marchand suit la réception du virement.";
      }),
  );
  document.querySelector("#bank-refresh-order")?.addEventListener(
    "click",
    () =>
      void handle(async () => {
        await loadBank();
        notice = "Suivi du virement actualisé.";
      }),
  );
  document.querySelector("#bank-new-cart")?.addEventListener("click", () => {
    cartId = "";
    orderId = "";
    cart = null;
    order = null;
    bankState = null;
    proofs = [];
    error = "";
    notice = "";
    save();
    render();
  });
}
void initialize();
