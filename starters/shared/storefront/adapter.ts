type Dependencies = {
  config: any;
  token: string;
  context: string;
  companies: any[];
  request: (p: string, m?: string, b?: any) => Promise<any>;
  refresh: () => Promise<void>;
};
const money = (n: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(
    n,
  );
export function starterAdapter(d: Dependencies) {
  const profile = d.config?.starter;
  if (!profile) return;
  document.title = profile.title;
  const h = document.querySelector("h1");
  if (h) h.textContent = profile.title;
  const intro = document.querySelector(".intro > div > p:last-child");
  if (intro) intro.textContent = profile.description;
  if (d.config.purchase_mode === "blocked") {
    const target = document.querySelector(".catalog");
    if (target)
      target.textContent =
        "Votre entreprise ne dispose pas d’un accès professionnel actif. Contactez le marchand.";
  }
  if (profile.private && !d.token) {
    const target = document.querySelector(".catalog");
    if (target)
      target.textContent =
        "Connectez vous avec un compte rattaché à une entreprise agréée pour accéder au catalogue et aux tarifs.";
  }
  const c = d.companies.find((c) => c.id === d.context);
  if (c?.professional) {
    void d
      .request(
        "/store/starter/reference-prices?company_id=" +
          encodeURIComponent(c.id),
      )
      .then((data) => {
        if (
          document.querySelector<HTMLSelectElement>("#context")?.value !== c.id
        )
          return;
        for (const price of data.prices || []) {
          const btn = document.querySelector<HTMLButtonElement>(
            `[data-add="${price.variant_id}"]`,
          );
          if (!btn) continue;
          const line = btn.parentElement!;
          if (line.querySelector("[data-reference]")) continue;
          const label = document.createElement("small");
          label.dataset.reference = "true";
          label.textContent = `Prix public de référence : ${money(price.amount)} HT`;
          line.firstElementChild?.append(label);
        }
      })
      .catch(() => {});
  }
  if (!d.token || !profile.self_registration) return;
  const section = document.createElement("section");
  section.className = "login";
  section.innerHTML =
    '<form id="open-company"><h2>Enregistrer une entreprise</h2><p>Créez un compte entreprise au tarif public. Aucun agrément professionnel n’est accordé par cette inscription.</p><label>Raison sociale<input name="name" required maxlength="200"></label><label>Adresse de facturation<input name="address_1" required></label><label>Ville<input name="city" required></label><label>Code postal<input name="postal_code" required></label><label>Téléphone de livraison<input name="phone" type="tel" required></label><button>Créer mon entreprise</button><p role="status"></p></form>';
  document.querySelector("main")?.append(section);
  section.querySelector("form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const status = form.querySelector('[role="status"]')!;
    const values = Object.fromEntries(new FormData(form));
    const btn = form.querySelector("button")!;
    btn.disabled = true;
    try {
      await d.request("/store/b2b/me/companies", "POST", {
        name: values.name,
        currency_code: "eur",
        billing_address: {
          address_1: values.address_1,
          city: values.city,
          postal_code: values.postal_code,
          country_code: "fr",
          phone: values.phone,
        },
      });
      await d.refresh();
    } catch (err) {
      status.textContent = (err as Error).message;
      btn.disabled = false;
    }
  });
}
