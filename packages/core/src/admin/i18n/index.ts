import locale_bs from "./locales/bs.json";
import locale_bg from "./locales/bg.json";
import locale_enGB from "./locales/enGB.json";
import locale_es from "./locales/es.json";
import locale_el from "./locales/el.json";
import locale_de from "./locales/de.json";
import locale_fi from "./locales/fi.json";
import locale_he from "./locales/he.json";
import locale_hr from "./locales/hr.json";
import locale_hu from "./locales/hu.json";
import locale_it from "./locales/it.json";
import locale_ja from "./locales/ja.json";
import locale_pl from "./locales/pl.json";
import locale_ptBR from "./locales/ptBR.json";
import locale_ptPT from "./locales/ptPT.json";
import locale_tr from "./locales/tr.json";
import locale_th from "./locales/th.json";
import locale_uk from "./locales/uk.json";
import locale_ro from "./locales/ro.json";
import locale_mk from "./locales/mk.json";
import locale_mn from "./locales/mn.json";
import locale_ar from "./locales/ar.json";
import locale_zhCN from "./locales/zhCN.json";
import locale_fa from "./locales/fa.json";
import locale_cs from "./locales/cs.json";
import locale_ru from "./locales/ru.json";
import locale_lt from "./locales/lt.json";
import locale_vi from "./locales/vi.json";
import locale_id from "./locales/id.json";
import locale_ko from "./locales/ko.json";
import locale_nl from "./locales/nl.json";
import locale_zhTW from "./locales/zhTW.json";
import locale_sv from "./locales/sv.json";
import { buyerTranslations } from "./buyer-translations";
import { coreTranslations } from "./core-translations";
import { offerTranslations } from "./offer-translations";
import { orderTranslations } from "./order-translations";
import { cartDetailTranslations } from "./cart-detail-translations";
export default {
  bs: locale_bs,
  bg: locale_bg,
  enGB: locale_enGB,
  es: locale_es,
  el: locale_el,
  de: locale_de,
  fi: locale_fi,
  he: locale_he,
  hr: locale_hr,
  hu: locale_hu,
  it: locale_it,
  ja: locale_ja,
  pl: locale_pl,
  ptBR: locale_ptBR,
  ptPT: locale_ptPT,
  tr: locale_tr,
  th: locale_th,
  uk: locale_uk,
  ro: locale_ro,
  mk: locale_mk,
  mn: locale_mn,
  ar: locale_ar,
  zhCN: locale_zhCN,
  fa: locale_fa,
  cs: locale_cs,
  ru: locale_ru,
  lt: locale_lt,
  vi: locale_vi,
  id: locale_id,
  ko: locale_ko,
  nl: locale_nl,
  zhTW: locale_zhTW,
  sv: locale_sv,

  "en": {
    "translation": {
      "b2b": {
        "reviewCampaign": "Review campaign association", "menu": { "buyers": "Buyers" },
        "core": coreTranslations.en,
        "payments": {
  "bankTransfer": "Bank transfer",
  "order": "Order",
  "company": "Company",
  "deletedCompany": "Deleted company",
  "paymentMethod": "Payment method",
  "status": "Status",
  "authorized": "Authorized",
  "received": "Received",
  "refunded": "Refunded",
  "created": "Created",
  "payments": "Payments",
  "companyOrderPaymentsAcrossAll": "Company order payments across all payment methods. Received amounts reflect recorded payments. Transfer proofs are tracked under Bank transfer.",
  "noPayments": "No payments",
  "paymentsForCompanyOrdersWill": "Payments for company orders will appear here.",
  "partiallyCaptured": "Partially captured",
  "captured": "Captured",
  "partiallyRefunded": "Partially refunded",
  "canceled": "Canceled"
},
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
            "pending": "Calculated at checkout",
            "estimate": "Estimated total",
            "atCheckout": "Let the buyer choose at checkout",
            "addressHint": "Choose an address to estimate shipping and taxes, or leave delivery to the buyer.",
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
    "reviewCampaign": "Vérifier la campagne associée", "menu": { "buyers": "Acheteurs" }, "core": coreTranslations.fr, "payments": {
  "bankTransfer": "Virement bancaire",
  "order": "Commande",
  "company": "Entreprise",
  "deletedCompany": "Entreprise supprimée",
  "paymentMethod": "Moyen de paiement",
  "status": "Statut",
  "authorized": "Autorisé",
  "received": "Reçu",
  "refunded": "Remboursé",
  "created": "Créé le",
  "payments": "Paiements",
  "companyOrderPaymentsAcrossAll": "Paiements des commandes entreprise, tous moyens de paiement. Les montants reçus correspondent aux encaissements enregistrés. Les justificatifs sont suivis dans Virement bancaire.",
  "noPayments": "Aucun paiement",
  "paymentsForCompanyOrdersWill": "Les paiements des commandes entreprise apparaîtront ici.",
  "partiallyCaptured": "Partiellement capturé",
  "captured": "Capturé",
  "partiallyRefunded": "Partiellement remboursé",
  "canceled": "Annulé"
},
        "cartDetail": cartDetailTranslations.fr, "offers": offerTranslations.fr,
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
        "pending": "Calcul à la commande",
        "estimate": "Total estimé",
        "atCheckout": "Laisser l’acheteur choisir à la commande",
        "addressHint": "Sélectionnez une adresse pour estimer les frais de livraison et les taxes, ou laissez ce choix à l’acheteur.",
        "regionHint": "Choisissez une région utilisant la devise de l’entreprise.",
        "salesChannelHint": "Choisissez le canal de vente de ce brouillon."
      }
    },
    "orders": { ...orderTranslations.fr, "company": "Entreprise", "contact": "Acheteur" }
  } } },
};
