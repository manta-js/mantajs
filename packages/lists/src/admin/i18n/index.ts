import { getI18n, useTranslation } from "react-i18next";
import type { i18n } from "i18next";

const fr: Record<string, string> = {
  "Selected variants": "Variantes sélectionnées",
  "Create product list": "Créer une liste de produits",
  "Publish product list": "Publier la liste de produits",
  "Lists do not fix prices or reserve stock. Publishing makes a product list available to business customers.": "Les listes ne figent pas les prix et ne réservent pas de stock. La publication rend la liste de produits accessible aux clients professionnels.",
  "Product lists": "Listes de produits", "References": "Références", "Total quantity": "Quantité totale",
  "Ready-to-use product selections published for business customers.": "Sélections de produits prêtes à l’emploi publiées pour les clients professionnels.",
  "Shared purchase lists owned by each company.": "Listes d’achat partagées propres à chaque entreprise.",

  "Add filter": "Ajouter un filtre", "Clear all": "Tout effacer", "Selected company": "Entreprise sélectionnée", "Selected customer": "Client sélectionné", "Search companies…": "Rechercher une entreprise…", "Search customers…": "Rechercher un client…",
  "of": "sur", "results": "résultats", "pages": "pages", "Previous": "Précédent", "Next": "Suivant",
  "Lists": "Listes", "Create list": "Créer une liste", "Edit list": "Modifier la liste",
  "Personal lists, shared Company wishlists and merchant templates.": "Listes personnelles, listes partagées d’entreprise et modèles marchands.",
  "Name": "Nom", "Title": "Titre", "Type": "Type", "Owner": "Propriétaire", "Publication": "Publication", "Created": "Création",
  "Personal": "Personnel", "Company": "Entreprise", "Merchant template": "Liste de produits", "Merchant": "Marchand",
  "Unnamed company": "Entreprise sans nom", "Unnamed customer": "Client sans nom", "Published": "Publié", "Draft": "Brouillon",
  "Published templates": "Modèles publiés", "Unpublished lists": "Listes non publiées", "Search title or list ID": "Rechercher une liste",
  "No lists yet": "Aucune liste", "Create a list or merchant template to get started.": "Créez une liste pour commencer.",
  "No matching lists": "Aucune liste correspondante", "Change your search or filters.": "Modifiez la recherche ou les filtres.",
  "Keep variant references and quantities for future purchases.": "Conservez les références des variantes et les quantités pour de futurs achats.",
  "Enter a title": "Saisissez un titre", "Personal list": "Wishlist personnelle", "Company wishlist": "Wishlist d’entreprise", "Customer": "Client",
  "Select a company": "Sélectionnez une entreprise", "Select a customer": "Sélectionnez un client", "Search…": "Rechercher…",
  "Publish template": "Publier le modèle", "Cancel": "Annuler", "Save": "Enregistrer", "Edit": "Modifier", "Delete": "Supprimer", "Retry": "Réessayer",
  "Lists do not fix prices or reserve stock. Publishing makes a merchant template available to signed-in customers.": "Les listes ne figent pas les prix et ne réservent pas de stock. La publication rend le modèle accessible aux clients connectés.",
  "Edit quantity": "Modifier la quantité", "Add product": "Ajouter un produit", "Choose a product variant for this list.": "Choisissez une variante de produit pour cette liste.",
  "Product": "Produit", "Product variant": "Variante de produit", "Select a product variant": "Sélectionnez une variante de produit", "Search products or SKU…": "Rechercher un produit ou une référence…",
  "Quantity": "Quantité", "Enter a quantity": "Saisissez une quantité", "Enter at least 1": "Saisissez au moins 1", "Enter at most 10000": "Saisissez au maximum 10000", "Enter a whole quantity": "Saisissez une quantité entière",
  "Prices, availability and purchase rules are checked when the list is added to a cart.": "Les prix, les disponibilités et les règles d’achat sont vérifiés lors de l’ajout au panier.",
  "Remove product": "Retirer le produit", "Delete list": "Supprimer la liste", "Remove this product from the list?": "Retirer ce produit de la liste ?",
  "Delete this list and its items? Copies and existing carts remain available.": "Supprimer cette liste et ses articles ? Les copies et les paniers existants sont conservés.",
  "Product removed": "Produit retiré", "List deleted": "Liste supprimée", "Unavailable product": "Produit indisponible", "Remove": "Retirer", "Loading list…": "Chargement de la liste…",
  "Products": "Produits", "Current product references and quantities. Prices and stock are checked in the destination cart.": "Références actuelles et quantités. Les prix et les stocks sont vérifiés dans le panier de destination.",
  "No products yet": "Aucun produit", "Add a product variant to this list.": "Ajoutez une variante de produit à cette liste.", "List saved": "Liste enregistrée", "Product saved": "Produit enregistré",
  "Enable Lists": "Activer les listes", "Allow customers and active company buyers to use saved lists.": "Autoriser les clients et les acheteurs actifs des entreprises à utiliser les listes.",
  "Personal lists": "Listes personnelles", "Allow each customer to manage their own lists.": "Autoriser chaque client à gérer ses listes personnelles.",
  "Company wishlists": "Wishlists d’entreprise", "Allow active buyers to share lists within their company.": "Autoriser les acheteurs actifs à partager des listes dans leur entreprise.",
  "Merchant templates": "Modèles marchands", "Allow customers to browse published templates and copy them or add them to a cart.": "Autoriser les clients à consulter les modèles publiés, à les copier et à les ajouter au panier.",
  "Lists settings saved": "Réglages des listes enregistrés", "Choose which saved-list features are available in your storefront.": "Choisissez les fonctionnalités de listes disponibles dans votre boutique.",
  "Lists are currently unavailable to customers. The individual feature settings below are retained.": "Les listes sont actuellement indisponibles pour les clients. Les réglages individuels ci-dessous sont conservés.",
  "Enabled": "Activé", "Disabled": "Désactivé", "Loading…": "Chargement…", "Disabling a feature preserves lists and their items. Merchant management remains available.": "La désactivation conserve les listes et leurs articles. La gestion par le marchand reste disponible.",
};
const en = { ...Object.fromEntries(Object.keys(fr).map(key => [key, key])), "Merchant template": "Product list", "Merchant templates": "Product lists", "Personal list": "Wishlist", "Personal": "Wishlist", "Create a list or merchant template to get started.": "Create a list to get started." };
function install(instance: i18n | undefined) {
  if (!instance || typeof instance.addResourceBundle !== "function") return;
  for (const [language, resources] of Object.entries({ en, fr })) {
    if (!instance.hasResourceBundle(language, "manta-lists")) instance.addResourceBundle(language, "manta-lists", resources, true, true);
  }
}
export function label(text: string): string {
  const instance = getI18n();
  install(instance);
  return instance?.t(text, { ns: "manta-lists", defaultValue: text, keySeparator: false, nsSeparator: false }) ?? text;
}
export function useListsLocale() {
  const { i18n: instance } = useTranslation("manta-lists", { useSuspense: false });
  install(instance);
  return instance?.language;
}
export default { en: { "manta-lists": en }, fr: { "manta-lists": fr } };

export const paginationTranslations = () => {
  const instance = getI18n();
  const native = (key: string, fallback: string) => instance?.t(`general.${key}`, { defaultValue: fallback }) ?? fallback;
  return { of: native("of", label("of")), results: native("results", label("results")), pages: native("pages", label("pages")), prev: native("prev", instance?.language?.startsWith("fr") ? label("Previous") : "Prev"), next: native("next", label("Next")) };
};
