import { buyerTranslations } from "./buyer-translations";
import { coreTranslations } from "./core-translations";
import { offerTranslations } from "./offer-translations";
import { orderTranslations } from "./order-translations";
export default {
  "en": {
    "translation": {
      "b2b": {
        "menu": { "buyers": "Buyers" },
        "core": coreTranslations.en,
        "offers": offerTranslations.en,
        "buyers": { ...buyerTranslations.en, "companies": "Company", "companiesTitle": "Companies", "access": "Access", "active": "Active", "inactive": "Inactive", "noMemberships": "No company memberships.", "editHeader": "Edit Buyer" },
        "drafts": {
          "create": {
            "title": "Create Draft Order",
            "description": "Create a Company draft order to prepare an order before it is placed.",
            "company": "Company",
            "companyHint": "Choose the Company the draft is for.",
            "buyer": "Buyer",
            "buyerHint": "Choose a registered buyer of the Company, if the contact has an account.",
            "contact": "Contact",
            "contactHint": "Enter the email of the person the order is placed with.",
            "address": "Company address",
            "addressHint": "Choose the Company address to ship to. The Company billing address is used for billing.",
            "regionHint": "Choose a region in the Company currency.",
            "salesChannelHint": "Choose the sales channel the draft is placed in."
          }
        },
        "orders": {
          ...orderTranslations.en,
          "company": "Company",
          "contact": "Contact"
        }
      }
    }
  },
  "fr": { "translation": { "b2b": {
    "menu": { "buyers": "Acheteurs" }, "core": coreTranslations.fr, "offers": offerTranslations.fr,
    "buyers": { ...buyerTranslations.fr, "companies": "Entreprise", "companiesTitle": "Entreprises", "access": "Accès", "active": "Actif", "inactive": "Inactif", "noMemberships": "Aucune appartenance à une entreprise.", "editHeader": "Modifier l’acheteur" },
    "orders": { ...orderTranslations.fr, "company": "Entreprise", "contact": "Contact" }
  } } },
};
