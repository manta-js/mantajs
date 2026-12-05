import { transferCurrentCart, type TransferRequest } from "./cart-transfer";
type Entity = Record<string, any>;
type Dependencies = {
  request: TransferRequest;
  download?: (path: string, filename: string) => Promise<void>;
  render: () => void;
  handle: (fn: () => Promise<void>) => Promise<void>;
  companyId: () => string;
  companyLabel: () => string;
  disabled: () => boolean;
  cartId?: () => string;
  onConfirmed: () => Promise<void>;
  onTransferred: (companyId: string, cartId: string) => void;
  onTransferPending: () => void;
};
const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
const amount = (value: unknown, currency = "eur") =>
  typeof value === "number"
    ? new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(
        value,
      )
    : "Non disponible";
const states: Record<string, string> = {
  draft: "En préparation",
  published: "À confirmer",
  changes_requested: "Modification demandée",
  confirmed: "Commande confirmée",
  withdrawn: "Retirée",
  requested: "Devis demandé au marchand",
  customer_rejected: "Devis refusé",
  merchant_rejected: "Demande refusée par le marchand",
};
export function createPropositionPanel(deps: Dependencies) {
  let propositions: Entity[] = [],
    selected = "",
    selectedPayment = "",
    outcome = "approved",
    message = "",
    resultOrder: Entity | null = null,
    quoteSettings: Entity = {};
  const root = () =>
    `/store/b2b/companies/${encodeURIComponent(deps.companyId())}/quotes`;
  const current = () =>
    propositions.find((proposition) => proposition.id === selected);
  const isBank = (method?: Entity) =>
    method?.provider_id?.startsWith("pp_bank-transfer_") ||
    method?.terms?.installments?.some((i: Entity) =>
      i.provider_id?.startsWith("pp_bank-transfer_"),
    );
  const methods = (proposition: Entity) =>
    (proposition.payment_options || []).filter(
      (m: Entity) =>
        proposition.bank_transfer_settings?.enabled !== false || !isBank(m),
    );
  const coreOnly = (proposition: Entity) =>
    proposition.payment_policy_version === null &&
    Array.isArray(proposition.payment_options) &&
    proposition.payment_options.length === 0;
  const validPolicy = (proposition: Entity) =>
    Number.isSafeInteger(proposition.payment_policy_version) &&
    proposition.payment_policy_version >= 0;
  const bankBase = (p: Entity) =>
    `/store/b2b/companies/${encodeURIComponent(deps.companyId())}/orders/${encodeURIComponent(p.order_id || p.draft_order_id)}`;
  const bankMarkup = (p: Entity, method?: Entity) => {
    const state = p.bank_transfer_state,
      settings = p.bank_transfer_settings || {};
    if (!state && !isBank(method)) return "";
    const proofs: Entity[] = p.bank_transfer_proofs || [];
    const canUpload = p.status !== "confirmed" || state?.status === "rejected";
    const instructions =
      state?.instructions ||
      settings.instructions ||
      method?.bank_transfer_instructions ||
      method?.instructions;
    return `<section class="message" aria-label="Virement bancaire" data-bank-transfer><h3>Virement bancaire</h3>${instructions ? `<p class="payment-note" style="white-space:pre-wrap">${esc(instructions)}</p>` : ""}${state?.message ? `<p role="status" data-bank-status>${esc(state.message)}</p>` : `<p>${settings.proof_required ? "Transmettez votre justificatif avant de confirmer la commande." : "Vous pouvez joindre un justificatif de virement."} ${settings.acceptance === "merchant" ? "Le marchand devra valider votre commande." : settings.acceptance === "funds" ? "Votre commande attendra la réception complète des fonds." : "Votre confirmation valide votre engagement."}</p>`}${proofs.map((proof) => `<p>${esc(proof.filename)} · Justificatif transmis ${deps.download ? `<button type="button" class="quiet" data-bank-proof-download="${esc(proof.id)}" data-filename="${esc(proof.filename)}" ${deps.disabled() ? "disabled" : ""}>Télécharger le justificatif</button>` : ""}</p>`).join("")}${canUpload ? `<label for="bank-proof-file">Justificatif ${settings.proof_required ? "obligatoire" : "facultatif"}<input id="bank-proof-file" type="file" accept="application/pdf,image/png,image/jpeg" ${deps.disabled() ? "disabled" : ""} /></label><small>PDF, PNG ou JPEG · 5 Mo maximum. Ce document reste privé.</small><button type="button" id="bank-proof-upload" class="quiet" ${deps.disabled() ? "disabled" : ""}>Transmettre le justificatif</button>` : ""}<p class="muted">Un justificatif ne vaut pas réception des fonds.</p></section>`;
  };
  const selectedMethod = (proposition: Entity) =>
    methods(proposition).find(
      (option: Entity) => option.code === selectedPayment,
    );
  const reconcile = () => {
    if (!current()) selected = propositions[0]?.id || "";
    const proposition = current();
    if (proposition && !selectedMethod(proposition))
      selectedPayment = methods(proposition)[0]?.code || "";
  };
  const load = async (version?: number) => {
    quoteSettings =
      (
        await deps.request(
          "/store/b2b/quote-settings",
          "GET",
          undefined,
          version,
        )
      ).quote_settings || {};
    const response = await deps.request(root(), "GET", undefined, version);
    propositions = response.quotes || response.propositions || [];
    reconcile();
  };
  const update = (proposition: Entity) => {
    const index = propositions.findIndex((row) => row.id === proposition.id);
    if (index >= 0) propositions[index] = proposition;
    else propositions.unshift(proposition);
    selected = proposition.id;
    reconcile();
  };
  const address = (value?: Entity) =>
    value
      ? `${esc(value.company || "")} ${esc(value.address_1)} · ${esc(value.postal_code)} ${esc(value.city)} · ${esc(value.country_code?.toUpperCase())}`
      : "Adresse non renseignée";
  const dueLabel = (i: Entity) =>
    i.due_at
      ? new Intl.DateTimeFormat("fr-FR").format(new Date(i.due_at))
      : (
          {
            invoice: "Après facturation",
            shipment: "Après expédition",
            confirmation: "À la confirmation",
          } as Entity
        )[i.due_event] || "Date prévue";
  const preview = (method: Entity, currency: string) =>
    method?.schedule_preview
      ? `<div class="message"><strong>À régler maintenant : ${amount(method.schedule_preview.amount_due_now, currency)}</strong><ul>${method.schedule_preview.installments.map((i: Entity) => `<li>${amount(i.amount, currency)} · ${esc(dueLabel(i))}</li>`).join("")}</ul></div>`
      : "";
  const scheduleMarkup = (p: Entity) => {
    const v = p.payment_schedule;
    if (!v) return "";
    const currency = v.schedule.currency_code;
    return `<section aria-label="Échéancier de la commande"><h3>Votre échéancier</h3><p>${amount(v.totals.paid, currency)} encaissés · ${amount(v.totals.authorized || 0, currency)} autorisés · ${amount(v.totals.remaining, currency)} restant dû</p>${v.installments.map((i: Entity) => `<div class="proposition-line"><div><strong>${esc(i.code)}</strong><p>${amount(i.amount, currency)} · ${esc(dueLabel(i))} · ${esc(({ paid: "Payée", planned: "À venir", due: "À régler", partially_paid: "Partiellement payée", overdue: "En retard", canceled: "Annulée" } as Entity)[i.status] || i.status)}</p></div>${i.remaining > 0 && ["due", "partially_paid", "overdue"].includes(i.status) && i.provider_id.includes("demo-card") ? `<form data-installment-pay="${esc(i.id)}"><label>Montant à régler<input name="amount" type="number" min="0.01" max="${i.remaining}" step="0.01" value="${i.remaining}" required></label><button ${deps.disabled() ? "disabled" : ""}>Régler cette échéance (simulation)</button></form>` : ""}</div>`).join("")}</section>`;
  };
  function markup() {
    const proposition = current(),
      disabled = deps.disabled();
    const order =
      proposition?.draft_order || proposition?.published_snapshot || {};
    const method = proposition && selectedMethod(proposition);
    const currency = order.currency_code || "eur";
    const confirmed = proposition?.status === "confirmed";
    const nativeOrder =
      resultOrder && resultOrder.id === proposition?.order_id
        ? resultOrder
        : order;
    const accepted = proposition?.payment_schedule?.schedule?.snapshot?.method;
    const totals = proposition?.payment_schedule?.totals;
    const bankState = proposition?.bank_transfer_state;
    const commercialLabel =
      bankState && !bankState.accepted
        ? "Commande en attente de validation"
        : "Commande confirmée";
    const needsProof =
      isBank(method) &&
      proposition?.bank_transfer_settings?.proof_required &&
      !proposition?.bank_transfer_proofs?.length;
    const canceled =
      proposition?.payment_schedule?.schedule?.status === "canceled";
    const paymentLabel = proposition && coreOnly(proposition)
      ? "Accord commercial enregistré"
      : canceled
      ? "Commande annulée"
      : totals
        ? totals.remaining === 0
          ? "Paiement enregistré"
          : totals.authorized > 0
            ? "Paiement autorisé"
            : totals.paid > 0
              ? "Paiement partiel enregistré · solde à échéance"
              : accepted?.provider_id?.includes("demo-bank") ||
                  accepted?.provider_id?.startsWith("pp_bank-transfer_")
                ? "Virement attendu · règlement à échéance"
                : "Règlement à échéance"
        : nativeOrder.payment_status === "captured"
          ? "Paiement enregistré"
          : proposition?.payment_code === "bank_transfer"
            ? "Virement attendu"
            : "Paiement autorisé";
    return `<section class="propositions history" aria-labelledby="propositions-title"><div class="section-title"><div><p class="eyebrow">PRÉPARÉ POUR ${esc(deps.companyLabel())}</p><h2 id="propositions-title">Vos devis commerciaux</h2></div><button type="button" class="quiet" id="propositions-refresh" ${disabled ? "disabled" : ""}>Actualiser les devis</button></div><p class="muted">Consultez la version proposée par le marchand. ${proposition && coreOnly(proposition) ? "Votre confirmation enregistre votre accord commercial et crée la commande." : "La commande sera créée à votre confirmation, selon le règlement choisi."}</p>${quoteSettings.customer_initiated ? `<button id="quote-request-cart" type="button" ${disabled || !deps.cartId?.() ? "disabled" : ""}>Demander un devis pour ce panier</button><p class="muted">Ce panier sera transféré dans vos préparations commerciales. Vous pourrez ensuite commencer un nouveau panier.</p>` : ""}${
      propositions.length
        ? `<div class="proposition-layout"><nav class="proposition-list" aria-label="Devis disponibles">${propositions.map((row) => `<button type="button" class="proposition-choice ${row.id === selected ? "is-selected" : ""}" data-proposition="${esc(row.id)}" aria-pressed="${row.id === selected}" ${disabled ? "disabled" : ""}><strong>Devis ${esc(row.draft_order?.display_id || row.id.slice(-8))}</strong><span>${esc(row.status === "confirmed" && row.bank_transfer_state && !row.bank_transfer_state.accepted ? "Commande en attente de validation" : states[row.status] || row.status)} · Version ${esc(row.revision)}</span><span>${amount((row.draft_order || row.published_snapshot)?.total, (row.draft_order || row.published_snapshot)?.currency_code)}</span></button>`).join("")}</nav>${
            proposition
              ? `<article class="proposition-detail" data-proposition-id="${esc(proposition.id)}"><div class="section-title"><h3>Version ${esc(proposition.revision)}</h3><span class="badge" data-proposition-status>${esc(canceled ? "Commande annulée" : confirmed ? commercialLabel : states[proposition.status] || proposition.status)}</span></div><div class="proposition-lines">${(order.items || []).map((item: Entity) => `<div class="proposition-line"><div><strong>${esc(item.product_title || item.title)}</strong><small>${esc(item.quantity)} × ${amount(item.unit_price, currency)} ${item.is_tax_inclusive ? "TTC" : "HT"}</small></div><strong>${amount(item.total ?? item.quantity * item.unit_price, currency)}</strong></div>`).join("")}</div><dl class="totals"><div><dt>Avant remises TTC</dt><dd>${amount(order.original_total, currency)}</dd></div><div><dt>Remises TTC</dt><dd>${amount(order.discount_total, currency)}</dd></div>${Number(order.credit_line_total) ? `<div><dt>Crédits TTC</dt><dd>${amount(order.credit_line_total, currency)}</dd></div>` : ""}<div><dt>Dont livraison TTC</dt><dd>${amount(order.shipping_total, currency)}</dd></div><div><dt>Dont TVA</dt><dd>${amount(order.tax_total, currency)}</dd></div><div class="grand-total"><dt>Total TTC proposé</dt><dd data-proposition-total>${amount(order.total, currency)}</dd></div></dl>${order.promotions?.length ? `<p>Promotions : ${order.promotions.map((promotion: Entity) => esc(promotion.code)).join(", ")}</p>` : ""}<div class="proposition-addresses"><p><strong>Livraison</strong><br>${address(order.shipping_address)}</p><p><strong>Facturation</strong><br>${address(order.billing_address)}</p></div>${
                  proposition.status === "changes_requested"
                    ? `<div role="status" class="message">Votre demande a été transmise au marchand. Une nouvelle version sera nécessaire avant de confirmer.${proposition.change_request ? `<p>${esc(proposition.change_request)}</p>` : ""}</div>`
                    : confirmed
                      ? `<div role="status" class="message success" data-proposition-confirmed><strong>${canceled ? "Commande annulée" : commercialLabel}</strong><p>${esc(paymentLabel)} · Commande ${esc(nativeOrder.display_id || proposition.order_id)}</p>${coreOnly(proposition) ? "" : bankState ? bankMarkup(proposition, accepted) : accepted?.provider_id?.includes("demo-bank") || proposition.payment_code === "bank_transfer" ? `<p>${esc(accepted?.instructions || "Retrouvez les instructions de virement auprès du marchand. Aucun règlement reçu à ce stade.")}</p>` : "<p>Carte de démonstration : aucun débit bancaire réel.</p>"}${scheduleMarkup(proposition)}</div>`
                      : proposition.status === "published" &&
                          !proposition.expired
                        ? `<div class="proposition-actions"><form id="proposition-change"><label for="proposition-message">Demander une modification<textarea id="proposition-message" name="message" rows="3" maxlength="2000" required ${disabled ? "disabled" : ""}>${esc(message)}</textarea></label><button type="submit" class="quiet" ${disabled ? "disabled" : ""}>Envoyer la demande de modification</button></form><form id="proposition-confirm">${coreOnly(proposition) ? `<p class="payment-note">Votre confirmation enregistre votre accord commercial sur cette version.</p>` : `<label for="proposition-payment">Mode de règlement autorisé<select id="proposition-payment" name="payment_code" ${disabled || !methods(proposition).length ? "disabled" : ""}>${methods(
                            proposition,
                          )
                            .map(
                              (option: Entity) =>
                                `<option value="${esc(option.code)}" ${selectedPayment === option.code ? "selected" : ""}>${esc(option.label)}</option>`,
                            )
                            .join(
                              "",
                            )}</select></label>${method?.provider_id?.includes("demo-card") ? `<label for="proposition-card-outcome">Simulation de carte<select id="proposition-card-outcome" ${disabled ? "disabled" : ""}><option value="approved" ${outcome === "approved" ? "selected" : ""}>Autorisation acceptée</option><option value="declined" ${outcome === "declined" ? "selected" : ""}>Autorisation refusée</option></select></label><small>Simulation locale uniquement. Aucun numéro de carte et aucun débit réel.</small>` : method ? `<p class="payment-note">${esc(method.instructions || "Le règlement sera attendu après confirmation.")}</p>` : `<p class="message">Aucun mode de règlement autorisé. Contactez le marchand.</p>`}`}${bankMarkup(proposition, method)}${preview(method, currency)}<p>Vous vous engagez sur cette version et son total.</p><button type="submit" ${disabled || (!coreOnly(proposition) && (!method || !validPolicy(proposition))) || needsProof ? "disabled" : ""}>${disabled ? "Traitement en cours…" : coreOnly(proposition) ? "Confirmer la commande" : method?.kind === "deferred" ? "Confirmer la commande par virement" : "Confirmer et payer"}</button></form></div>`
                        : `<div class="message">${proposition.expired ? "Ce devis a expiré. Demandez une nouvelle version au marchand." : proposition.status === "requested" || proposition.status === "draft" ? "Le marchand prépare votre devis. Vous pourrez confirmer sa version publiée." : "Ce devis est fermé. Il ne peut plus être confirmé."}</div>`
                }${proposition.expires_at ? `<p>Valable jusqu’au ${esc(new Date(proposition.expires_at).toLocaleString("fr-FR"))}</p>` : ""}<section aria-label="Discussion du devis"><h3>Discussion</h3>${(proposition.messages || []).map((m: Entity) => `<p><strong>${m.author_type === "merchant" ? "Marchand" : "Client"} · Version ${esc(m.revision)}</strong><br>${esc(m.text)}</p>`).join("")}${!["withdrawn", "customer_rejected", "merchant_rejected"].includes(proposition.status) ? `<form id="quote-discussion"><label>Message au marchand<textarea name="text" rows="2" maxlength="4000" required></textarea></label><button ${disabled ? "disabled" : ""}>Envoyer le message</button></form>` : ""}${["requested", "published", "changes_requested"].includes(proposition.status) && !proposition.expired ? `<button id="quote-reject" class="quiet" ${disabled ? "disabled" : ""}>Refuser ce devis</button>` : ""}</section>${proposition.history?.length ? `<details class="proposition-history"><summary>Historique des versions et échanges</summary><ol>${proposition.history.map((event: Entity) => `<li><strong>Version ${esc(event.revision ?? "")}</strong> · ${esc(states[event.status] || event.action || event.type || "Mise à jour")}${event.message || event.change_request ? `<p>${esc(event.message || event.change_request)}</p>` : ""}${event.created_at ? `<small>${esc(new Date(event.created_at).toLocaleString("fr-FR"))}</small>` : ""}</li>`).join("")}</ol></details>` : ""}</article>`
              : ""
          }</div>`
        : `<div class="empty"><h3>Aucun devis disponible</h3><p>Les propositions publiées par le marchand apparaîtront ici. Votre panier reste indépendant.</p></div>`
    }</section>`;
  }
  function bind() {
    const listen = (id: string, event: string, fn: (event: Event) => void) =>
      document.getElementById(id)?.addEventListener(event, fn);
    listen("bank-proof-upload", "click", () => {
      const p = current();
      const file =
        document.querySelector<HTMLInputElement>("#bank-proof-file")
          ?.files?.[0];
      if (!p) return;
      void deps.handle(async () => {
        if (!file)
          throw new Error("Sélectionnez le justificatif à transmettre.");
        if (file.size > 5 * 1024 * 1024)
          throw new Error(
            "Le justificatif dépasse 5 Mo. Choisissez un fichier plus petit.",
          );
        const content_base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () =>
            reject(new Error("Impossible de lire le justificatif"));
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.readAsDataURL(file);
        });
        await deps.request(`${bankBase(p)}/bank-transfer-proof`, "POST", {
          filename: file.name,
          content_base64,
        });
        await load();
      });
    });
    document
      .querySelectorAll<HTMLButtonElement>("[data-bank-proof-download]")
      .forEach((button) => {
        button.onclick = () => {
          const p = current();
          if (!p || !deps.download) return;
          void deps.handle(() =>
            deps.download!(
              `${bankBase(p)}/bank-transfer-proof/${encodeURIComponent(button.dataset.bankProofDownload!)}/download`,
              button.dataset.filename || "justificatif",
            ),
          );
        };
      });
    listen(
      "quote-request-cart",
      "click",
      () =>
        void deps.handle(async () => {
          const cartId = deps.cartId?.();
          if (!cartId) return;
          const companyId = deps.companyId();
          const response = await transferCurrentCart({
            companyId, cartId, request: deps.request,
            storage: sessionStorage, newKey: () => crypto.randomUUID(),
          });
          if (response.transfer?.status !== "completed") {
            deps.onTransferPending();
            return;
          }
          deps.onTransferred(companyId, cartId);
          if (response.proposition) update(response.proposition);
          else await load();
        }),
    );
    listen("quote-discussion", "submit", (event) => {
      event.preventDefault();
      const p = current();
      if (!p) return;
      const text = String(
        new FormData(event.target as HTMLFormElement).get("text") || "",
      ).trim();
      void deps.handle(async () => {
        const response = await deps.request(
          `${root()}/${encodeURIComponent(p.id)}/messages`,
          "POST",
          { revision: p.revision, text },
        );
        update(response.quote || response.proposition);
      });
    });
    listen("quote-reject", "click", () => {
      const p = current();
      if (!p) return;
      void deps.handle(async () => {
        const response = await deps.request(
          `${root()}/${encodeURIComponent(p.id)}/reject`,
          "POST",
          { revision: p.revision },
        );
        update(response.quote || response.proposition);
      });
    });
    listen(
      "propositions-refresh",
      "click",
      () =>
        void deps.handle(async () => {
          await load();
        }),
    );
    document.querySelectorAll<HTMLButtonElement>("[data-proposition]").forEach(
      (button) =>
        (button.onclick = () => {
          selected = button.dataset.proposition!;
          resultOrder = null;
          reconcile();
          deps.render();
        }),
    );
    listen("proposition-message", "input", (event) => {
      message = (event.target as HTMLTextAreaElement).value;
    });
    listen("proposition-payment", "change", (event) => {
      selectedPayment = (event.target as HTMLSelectElement).value;
      deps.render();
    });
    listen("proposition-card-outcome", "change", (event) => {
      outcome = (event.target as HTMLSelectElement).value;
    });
    listen("proposition-change", "submit", (event) => {
      event.preventDefault();
      const proposition = current();
      if (!proposition) return;
      const text = message.trim();
      if (!text) return;
      void deps.handle(async () => {
        const response = await deps.request(
          `${root()}/${encodeURIComponent(proposition.id)}/request-change`,
          "POST",
          { revision: proposition.revision, message: text },
        );
        update(response.proposition);
        message = "";
      });
    });
    document
      .querySelectorAll<HTMLFormElement>("[data-installment-pay]")
      .forEach(
        (form) =>
          (form.onsubmit = (event) => {
            event.preventDefault();
            const p = current();
            if (!p) return;
            void deps.handle(async () => {
              const endpoint = `/store/b2b/companies/${encodeURIComponent(deps.companyId())}/orders/${encodeURIComponent(p.order_id)}/payment-schedule`;
              const result = await deps.request(
                `${endpoint}/installments/${form.dataset.installmentPay}/payment-requests`,
                "POST",
                {
                  amount: Number(new FormData(form).get("amount")),
                  idempotency_key: crypto.randomUUID(),
                  data: { outcome: "approved" },
                },
              );
              await deps.request(
                `${endpoint}/requests/${result.request.id}/authorize`,
                "POST",
                {},
              );
              await load();
            });
          }),
      );
    listen("proposition-confirm", "submit", (event) => {
      event.preventDefault();
      const proposition = current();
      if (!proposition || proposition.status !== "published" || proposition.expired || deps.disabled()) return;
      if (!coreOnly(proposition) && (!selectedMethod(proposition) || !validPolicy(proposition))) return;
      const method = selectedMethod(proposition);
      if (isBank(method) && proposition.bank_transfer_settings?.proof_required && !proposition.bank_transfer_proofs?.length) return;
      const payment_code = selectedPayment;
      void deps.handle(async () => {
        const response = await deps.request(
          `${root()}/${encodeURIComponent(proposition.id)}/confirm`,
          "POST",
          {
            revision: proposition.revision,
            ...(!coreOnly(proposition) ? {
              payment_code,
              payment_policy_version: proposition.payment_policy_version,
              ...(method?.provider_id?.includes("demo-card") ? { payment_data: { outcome } } : {}),
            } : {}),
          },
        );
        resultOrder = response.order;
        update(response.proposition);
        await deps.onConfirmed();
      });
    });
  }
  return {
    markup,
    bind,
    load,
    clear: () => {
      propositions = [];
      selected = "";
      selectedPayment = "";
      message = "";
      resultOrder = null;
    },
  };
}
