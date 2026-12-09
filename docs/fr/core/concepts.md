---
title: "Les concepts de Core"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/core/concepts/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/core/concepts.md"
---

# Les concepts de Core

Source: https://mantajs.com/fr/docs/core/concepts/

Comprenez qui peut acheter pour une entreprise avant de construire le parcours d’achat. Un Customer Medusa est la fiche d’une personne, une Company est le compte d’achat, et le rattachement Buyer autorise ce client à l’utiliser. Les exemples ci-dessous expliquent le partage et la révocation ; poursuivez avec l’API Store si ces règles correspondent à votre besoin.

<a id="vocabulary"></a>
## Vocabulaire

| Terme | Sens |
| --- | --- |
| Client (`Customer`) | Une personne enregistrée dans Medusa. Ses achats personnels restent séparés de ses achats entreprise. |
| Entreprise (`Company`) | Le compte d’achat. Actif ou suspendu, avec une devise. |
| Rattachement d’acheteur (`Buyer`) | Relie un client à une entreprise. Actif ou révoqué. |
| Groupe d’entreprises (`CompanyGroup`) | Une audience d’entreprises. Une entreprise peut appartenir à plusieurs groupes. |
| Créateur | La personne qui a créé le panier. Conservée lorsqu’elle est connue. |
| Auteur de la commande | La personne, ou le marchand, qui a passé la commande. Peut différer du créateur. |

<a id="an-example-from-first-cart-to-revocation"></a>
## Un exemple, du premier panier à la révocation

1. Alice est une cliente. Elle est acheteuse active pour deux entreprises, A et B.
2. Elle crée un panier pour A. C’est un panier Medusa natif, lié à A.
3. Karim, également acheteur pour A, reprend ce panier et le finalise.
4. La commande Medusa reste liée à A. Core conserve Alice comme créatrice du panier et Karim comme la personne qui a passé la commande.
5. Le rattachement d’Alice à A est révoqué. Dès lors, son accès à A est refusé, même avec une session valide. Ses achats personnels et ses achats pour B restent inchangés.

<a id="what-buyers-share"></a>
## Ce que partagent les acheteurs

Les acheteurs actifs d’une entreprise active partagent ses paniers, son carnet d’adresses et son historique de commandes. Un collègue peut reprendre un panier ; le créateur est conservé. Révoquer le rattachement d’un acheteur bloque ses requêtes suivantes. Cela n’efface pas l’historique et n’annule pas un paiement en cours.

<a id="personal-or-company-always-explicit"></a>
## Personnel ou entreprise : toujours explicite

Une même personne peut acheter pour elle le samedi et pour son employeur le mardi. Core ne devine jamais : l’entreprise est indiquée dans chaque requête.

- Achat personnel : les routes Store natives.
- Achat entreprise : `/store/b2b/companies/:company_id/…`
- Chaque panier entreprise est lié à une seule entreprise. Il n’existe pas d’« entreprise courante » globale qui changerait tous les onglets à la fois.

[API Store : paniers et commandes entreprise](api.md#store-routes)

<a id="prices-and-promotions"></a>
## Prix et promotions

Pour un achat entreprise, Core transmet aux moteurs Medusa l’entreprise, ses groupes, le type de commerce (`b2b`) et le canal de vente. Medusa calcule le prix avec ses propres règles.

- Les groupes clients personnels ne s’appliquent pas aux achats entreprise.
- Les règles globales Medusa continuent de s’appliquer.
- Être acheteur d’une entreprise ne donne aucune remise en soi : ciblez une liste de prix ou une promotion sur l’entreprise ou ses groupes.

Ouvrez l’entrée **Price Lists** ou **Promotions** de Core dans l’Admin natif, ou l’entrée B2B correspondante dans Dashboard. Dans **Create**, recherchez et sélectionnez les entreprises ou groupes d’entreprises. Terminez les étapes natives, enregistrez, puis rouvrez **Company audience** pour vérifier ou modifier le ciblage. Avec les deux familles, les deux critères doivent être satisfaits. Les groupes clients personnels restent distincts.

Ouvrez **Campaigns** sous **Promotions** B2B dans Dashboard, ou l’entrée **Campaigns** de Core dans l’Admin natif. Définissez budget et dates natifs, puis associez des promotions exclusivement B2B et non rattachées. Ciblez entreprises/groupes d’entreprises sur chaque promotion : la campagne ne propage aucune audience et reste B2B lorsqu’elle est vide. Ces budgets promotionnels ne sont pas des plafonds d’achat ou de dépense entreprise.

[Cibler les listes de prix et promotions](api.md#admin-routes)

<a id="company-groups-an-audience-not-a-hierarchy"></a>
## Groupes d’entreprises : une audience, pas une hiérarchie

Un groupe d’entreprises (`CompanyGroup`) réunit les entreprises que vous souhaitez cibler avec les mêmes listes de prix et promotions.

- Il ne donne aucun accès aux commandes des autres entreprises.
- Il ne crée ni maison mère ni droits hérités.
- Retirer une entreprise d’un groupe change les prix futurs, jamais une commande déjà passée.
