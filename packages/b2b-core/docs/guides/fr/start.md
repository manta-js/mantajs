# Démarrer avec Core 1.0.2

Core s’installe dans une application Medusa fonctionnelle ; la version prise en charge est Medusa2.23.1. Core ajoute des comptes d’achat Company tout en conservant les achats personnels Customer. Les Buyers actifs d’une Company partagent ses paniers, adresses et historique.

1. Vérifier ce modèle de partage avec [adoption](../../adoption.md).
2. Installer `@mantajs/core@1.0.2`, le déclarer dans Medusa, migrer une base de test et construire l’Admin natif selon [installation](../../installation.md).
3. Préparer région/devise, catalogue/prix/stock, livraison/paiement, puis créer une Company et rattacher un Customer existant. Suivre le [premier parcours du README](../../../README.md#préparer-la-première-commande) et le [parcours Store](../../use-cases.md) pour commander.
4. Contrôler personnel/A/B, reprise par un collègue, révocation, attribution persistante et acteur courant du placement.

L’Admin natif affiche déjà les pages Company du Core. Dashboard1.0.2 organise facultativement leur navigation. L’application conserve son storefront, sa politique d’admission, son authentification, ses providers et son déploiement.

CompanyGroups sont des audiences commerciales, sans hiérarchie ni héritage de droits. Quotation, Sales Proposals, Documents et les autres add-ons ont leurs propres contrats et qualification. Une création Cart→Draft interrompue peut demander un rapprochement opérationnel, sans réparation automatique.

Consulter [API](../../api.md), [extensions](../../extensions.md), [exploitation](../../operations.md) et [compatibilité](../../compatibility.md). Le reçu de l’archive finale détermine le verdict de livraison.
