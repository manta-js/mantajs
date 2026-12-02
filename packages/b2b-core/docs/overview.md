# Domaine et capacités


[Référence](index.md) · [Données](data.md) · [Use cases](use-cases.md)

Une personne peut acheter personnellement et représenter plusieurs entreprises. Company conserve adresses, paniers et historique lorsqu'un employé part. Une commande B2B reste une Order Medusa normale, attribuée à Company par un OrderContext. Core réutilise les moteurs Pricing, Promotion, Tax, Payment, Fulfillment et Inventory.

| Terme | Sens |
| --- | --- |
| Customer | Personne authentifiée ; ses achats B2C restent personnels. |
| Company | Compte commercial acheteur actif/suspendu, avec une devise. |
| Buyer | Appartenance active/révoquée entre un Customer et une Company. |
| User / SalesRepresentative | Identité marchande native / affectation informative à Company, sans ACL implicite. |
| CompanyGroup | Audience commerciale statique ; plusieurs groupes par Company. |
| Créateur | Personne à l'origine d'un panier ; provenance historique. |
| Acteur de placement | Personne ou marchand qui finalise effectivement ; peut différer du créateur. |

## Contrat fourni

Les membres actifs d'une Company active partagent ses paniers et son historique. Un collègue peut reprendre un panier ; le créateur historique reste conservé. La révocation interdit les prochains appels acheteur avec la session existante. Elle n'efface ni l'historique ni une opération financière déjà engagée.

Company possède une facturation singleton et plusieurs livraisons. Le téléphone est une donnée d'adresse/transaction ; l'e-mail de commande est explicite. Company n'a pas de champs généraux `email`/`phone`. Les adresses copiées vers Cart/Order et les snapshots ne suivent pas les modifications ultérieures du carnet.

Prix et promotions reçoivent `company_id`, `company_group_ids` courants, `commerce_type` et le canal effectif. Les groupes personnels CustomerGroup sont exclus du calcul B2B sans modifier l'identité persistée. Les règles globales natives restent applicables ; Core n'invente pas de priorité « entreprise > groupe > public ». Une appartenance Company seule ne signifie ni remise ni agrément professionnel.

L'Admin fournit Companies, CompanyGroups, commandes B2B et audiences. Détails, paiements, expéditions, retours et remboursements restent natifs. Les Draft Orders Company utilisent le moteur Draft natif ; négociation bilatérale avec publication/révision/expiration appartient à un autre plugin.

## Frontières

Core ne fournit pas de holding/filiales, héritage de droits, budgets, rôles acheteurs, circuit d'approbation, département ni portefeuille commercial restrictif. Une CompanyGroup commune n'accorde pas accès aux commandes des autres Companies. Une hiérarchie mère-fille demande un contrat explicite et une extension testée.

Invitations, factures PDF, crédit, échéanciers et PSP réels ne sont pas fournis par Core seul. Un identifiant fiscal en metadata ne crée pas une exonération. Un canal distribue les produits ; sa connaissance n'autorise pas l'accès Company. Un portail privé ajoute sa politique serveur sur les voies natives et Company.

Les [cinq usages et la décision d’adoption](adoption.md) distinguent Core, politique applicative et add-ons. Les compositions à qualifier et les preuves historiques sont distinguées dans [compatibilité](compatibility.md). La présence d'une capacité native ou d'un hook ne certifie pas tous les providers ou toutes les variantes de parcours.
