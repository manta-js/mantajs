---
title: "Le modèle de données de Core"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/core/data-model/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/core/data-model.md"
---

# Le modèle de données de Core

Source: https://mantajs.com/fr/docs/core/data-model/

Utilisez cette page pour écrire du code backend qui lit les données entreprise ou les relie aux paniers et commandes Medusa natifs. Core conserve comptes entreprise, rattachements d’acheteurs, groupes et adresses dans son module b2b_core. Consultez les objets et les liens ci-dessous, puis appliquez les règles d’accès avant d’utiliser Query ou un workflow.

<a id="overview"></a>
## Vue d’ensemble

Modèle de données

```
Customer (Medusa) ──< Buyer >── Company ──< CompanyAddress
                                   │
                                   └──< CompanyGroupMembership >── CompanyGroup

Cart (Medusa)  ── CartContext  ──> Company     one company per cart
Order (Medusa) ── OrderContext ──> Company     one company per order
```

Un module Medusa regroupe des données et la logique backend associée. Le module b2b_core de Core contient les données entreprise ; les modules natifs Medusa conservent les clients, paniers et commandes. Un client peut être rattaché à plusieurs entreprises. Chaque entreprise possède ses adresses et peut appartenir à plusieurs groupes d’entreprises. Un panier ou une commande entreprise est lié à une seule entreprise ; les achats personnels n’ont pas de contexte entreprise.

<a id="objects"></a>
## Objets

| Objet | Principaux champs et règles |
| --- | --- |
| `Company` | `name`, `slug` unique, `currency_code` (`eur` par défaut), `status` (`active` ou `suspended`), `metadata`. |
| `CompanyAddress` | `kind` (`billing` ou `shipping`), `label`, `first_name`, `last_name`, `address_1`, `address_2`, `city`, `postal_code`, `country_code`, `province`, `phone`, `is_default_shipping`. Au plus une adresse de facturation non supprimée et une adresse de livraison par défaut par entreprise. |
| `Buyer` | `company_id`, `customer_id`, `active`. Un rattachement par entreprise et client. Le désactiver révoque l’accès ; le réactiver réutilise le même rattachement. |
| `CompanyGroup` | `name`, `description`. |
| `CompanyGroupMembership` | `company_id`, `company_group_id`. |
| `CartContext` | `cart_id` unique, `company_id`, `customer_id` du créateur, `origin`. |
| `OrderContext` | `order_id` unique, `company_id`, `customer_id`, `origin`, `placed_by_actor_type`, `placed_by_actor_id`, `snapshot`. |
| `CommerceSetting` | `mode` : `mixed` ou `b2b_only`. Lu par Dashboard. |

Trois objets techniques complètent le module : `OrderPlacement` (provenance d’une commande), `CartHold` (blocage d’achat d’un panier, posé par un autre module ou par un transfert Core panier vers brouillon) et `CartDraftPreparation` (préparation d’un brouillon de commande depuis un panier). Tous les objets Core, comme les modèles Medusa, ont un identifiant, des horodatages et une suppression logique.

> `origin` (`store`, `admin`, `import`, `system`, `legacy`) et `placed_by_actor_type` (`customer`, `user`, `system`) indiquent la provenance d’une commande et qui l’a passée. Ils n’accordent aucun droit d’accès.

<a id="links-to-medusa-objects"></a>
## Liens vers les objets Medusa

Les liens de modules relient des objets appartenant à des modules Medusa différents sans les recopier. Query est le service de lecture backend de Medusa : il suit ces liens avec les alias ci-dessous. Un alias est le nom du champ utilisé pour accéder aux objets liés.

| Depuis | Alias | Vers |
| --- | --- | --- |
| `Customer` | `customer.b2b_buyers` | ses rattachements d’acheteur (`Buyer`) |
| `Cart` | `cart.b2b_context` | son contexte entreprise (`CartContext`) |
| `Order` | `order.b2b_context` | son contexte entreprise (`OrderContext`) |

> Lire un lien avec Query ne vérifie pas les droits. Les routes contrôlent l’accès côté serveur.

<a id="attribution-and-snapshot"></a>
## Données conservées à la commande

- Un panier partagé conserve son créateur lorsqu’un collègue le reprend.
- L’auteur de la commande figure dans `OrderContext.placed_by_actor_type` et `placed_by_actor_id`. `Order.customer_id` peut encore désigner le créateur.
- Lorsqu’un membre de votre équipe crée une commande dans l’Admin pour une entreprise, la commande peut être liée à l’entreprise sans être rattachée à un client Medusa (`Order.customer_id` vide). L’utilisateur Admin qui passe la commande est enregistré séparément.
- À la commande, un instantané (`snapshot`) conserve l’identité de l’entreprise (id, nom, slug, devise), les adresses et l’e-mail de contact. Modifier ensuite l’entreprise ne réécrit pas les commandes passées.

<a id="rules"></a>
## Règles

- Rattacher deux fois un panier à la même entreprise retourne le lien existant. Le rattacher à une autre entreprise est refusé.
- Suspendre une entreprise bloque l’accès de ses acheteurs aux routes Store de l’entreprise. Les marchands peuvent toujours consulter et gérer ses commandes dans l’Admin.
- Révoquer le rattachement d’un acheteur conserve l’historique.
- Une entreprise ayant des commandes ne peut pas être supprimée par l’API.
- Utilisez les workflows Core pour vos écritures. Les appels CRUD directs aux services ne contrôlent pas l’accès de l’appelant et ne déclenchent pas les validateurs d’extension ; réservez-les au code backend autorisé.

[Workflows et extensions Core](extending.md)
