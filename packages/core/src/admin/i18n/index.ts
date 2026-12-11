import { buyerTranslations } from "./buyer-translations";
import { coreTranslations } from "./core-translations";
import { offerTranslations } from "./offer-translations";
import { orderTranslations } from "./order-translations";
import { cartDetailTranslations } from "./cart-detail-translations";
export default {
  "en": {
    "translation": {
      "b2b": {
        "menu": { "buyers": "Buyers" },
        "core": coreTranslations.en,
        "cartDetail": cartDetailTranslations.en,
        "offers": offerTranslations.en,
        "buyers": { ...buyerTranslations.en, "companies": "Company", "companiesTitle": "Companies", "access": "Access", "active": "Active", "inactive": "Inactive", "noMemberships": "No company memberships.", "editHeader": "Edit Buyer" },
        "drafts": {
          "create": {
            "title": "Create Draft Order",
            "description": "Create a Company draft order to prepare an order before it is placed.",
            "company": "Company",
            "companyHint": "Choose the Company the draft is for.",
            "buyer": "Buyer",
            "buyerHint": "Choose an active buyer of the Company.",
            "buyerRequired": "Choose a buyer of the Company.",
            "noBuyers": "This Company has no available buyers. Add a buyer before creating a draft order.",
            "manageBuyers": "Manage Company buyers",
            "contact": "Buyer email",
            "contactHint": "Enter the email of the Buyer placing the order.",
            "address": "Company address",
            "addressHint": "Choose the Company address to ship to. The Company billing address is used for billing.",
            "regionHint": "Choose a region in the Company currency.",
            "salesChannelHint": "Choose the sales channel the draft is placed in."
          }
        },
        "orders": {
          ...orderTranslations.en,
          "company": "Company",
          "contact": "Buyer"
        }
      }
    }
  },
  "fr": { "translation": { "b2b": {
    "menu": { "buyers": "Acheteurs" }, "core": coreTranslations.fr, "cartDetail": cartDetailTranslations.fr, "offers": offerTranslations.fr,
    "buyers": { ...buyerTranslations.fr, "companies": "Entreprise", "companiesTitle": "Entreprises", "access": "Accès", "active": "Actif", "inactive": "Inactif", "noMemberships": "Aucune appartenance à une entreprise.", "editHeader": "Modifier l’acheteur" },
    "drafts": {
      "create": {
        "title": "Créer un brouillon de commande",
        "description": "Créez un brouillon de commande pour préparer un achat au nom d’une entreprise.",
        "company": "Entreprise",
        "companyHint": "Choisissez l’entreprise concernée par ce brouillon.",
        "buyer": "Acheteur",
        "buyerHint": "Choisissez un acheteur actif de l’entreprise.",
        "buyerRequired": "Choisissez un acheteur de l’entreprise.",
        "noBuyers": "Cette entreprise n’a aucun acheteur disponible. Ajoutez un acheteur avant de créer un brouillon de commande.",
        "manageBuyers": "Gérer les acheteurs de l’entreprise",
        "contact": "Email de l’acheteur",
        "contactHint": "Indiquez l’adresse e-mail de l’acheteur pour cette commande.",
        "address": "Adresse de l’entreprise",
        "addressHint": "Choisissez l’adresse de livraison de l’entreprise. Son adresse de facturation sera utilisée pour la facturation.",
        "regionHint": "Choisissez une région utilisant la devise de l’entreprise.",
        "salesChannelHint": "Choisissez le canal de vente de ce brouillon."
      }
    },
    "orders": { ...orderTranslations.fr, "company": "Entreprise", "contact": "Acheteur" }
  } } },
};
