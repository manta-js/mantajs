# Données, relations et invariants

[Référence](index.md) · [Extensions](extensions.md) · [Migrations](operations.md)

Le module est résolu sous `b2b_core`. Les douze modèles ont IDs, dates et suppression logique Medusa. Les attributs ci-dessous sont le contrat métier ; les déclarations TypeScript distribuées décrivent les types générés.

| Modèle | Champs métier et invariants |
| --- | --- |
| Company (`b2b_company`, `bcomp`) | `name`, `slug` unique, `currency_code` (défaut `eur`), `status=active/suspended`, `metadata` nullable. Aucun `email`, `phone`, parent ou société fille. |
| CompanyAddress (`b2b_company_address`, `bcaddr`) | `company_id`, `kind=billing/shipping`, `label`, noms, entreprise destinataire, lignes, ville, code postal, pays, province/téléphone nullables, metadata nullable, `is_default_shipping`. Au plus une facturation vivante et une livraison par défaut vivante par Company. |
| Buyer (`b2b_buyer`, `bbuyer`) | `company_id`, `customer_id`, `active`. Couple entreprise/personne unique ; révocation par désactivation, réactivation du même lien. |
| CartContext (`b2b_cart_context`, `bcctx`) | `cart_id` unique, `company_id`, `customer_id` créateur, `origin`. Une attribution par panier. |
| OrderContext (`b2b_order_context`, `boctx`) | `order_id` unique, `company_id`, `customer_id` nullable, `origin`, `placed_by_actor_type/id` nullables, `snapshot_version`, `snapshot`. Une attribution par commande. |
| SalesRepresentative (`b2b_sales_representative`, `bsrep`) | `company_id`, `user_id`, couple unique ; affectation informative, sans nouveau droit marchand. |
| CompanyGroup (`b2b_company_group`, `bcgrp`) | `name`, description/metadata nullables ; nom non unique, audience statique. |
| CompanyGroupMembership (`b2b_company_group_membership`, `bcgmem`) | `company_id`, `company_group_id` ; couple vivant unique, Companies multigroupes. |
| CommerceSetting (`b2b_commerce_setting`, `bcset`) | `scope` unique et `mode=mixed/b2b_only` ; réglage boutique durable, sans octroi de droits. |
| OrderPlacement (`b2b_order_placement`, `bplace`) | `company_id`, `customer_id` historique nullable, `cart_id`/`order_id` nullables, `origin`. Journal durable de provenance Company ; le lien de commande reste vivant après succès. |
| CartDraftPreparation (`b2b_cart_draft_preparation`, `bcdp`) | Company, panier, marchand, ID natif de draft réservé unique, empreinte de requête, mode `copy/transfer`, état et snapshot source. Voir la préparation ci-dessous. |
| CartHold (`b2b_cart_hold`, `bchold`) | `cart_id` unique vivant, `company_id` indexé, `holder_module`, `holder_ref`, `state=pending/committed/released` (défaut pending), `held_at`, `committed_at`/`released_at` nullables. Une ligne par panier ; voir [gel d'achat](#gel-dachat-du-panier). |

`origin` vaut `store`, `admin`, `import`, `system` ou `legacy`. `placed_by_actor_type` vaut `customer`, `user` ou `system`. Ces champs racontent une provenance ; ils ne donnent pas une permission. Les anciens contextes reçoivent `legacy`, sans inventer un acteur.

## Ownership et liens natifs

Company possède adresses, buyers, cart_contexts, order_contexts, sales_representatives et group_memberships. Le nom interne de relation est `owning_company` avec FK `company_id` ; le champ d'adresse `company` reste un texte imprimable. CompanyGroup possède `memberships`.

Les links read-only raccordent Buyer–Customer, CartContext–Cart, OrderContext–Order et SalesRepresentative–User dans les deux sens. Les alias natifs sont `customer.b2b_buyers`, `cart.b2b_context`, `order.b2b_context` et `user.b2b_sales_representatives`. Ils réutilisent les IDs stockés ; un link Query n'est pas un contrôle d'accès HTTP.

Des FKs vers Company utilisent `ON DELETE RESTRICT`. Les contraintes historiques ajoutées `NOT VALID` protègent les nouvelles écritures sans effacer les anciennes anomalies ; leur validation demande une opération explicite. Les contraintes d'unicité et verrous transactionnels protègent facturation, défaut de livraison et attribution, y compris contre certaines écritures CRUD concurrentes.

## Attribution et snapshot

Un panier partagé garde son créateur même si un collègue le reprend. OrderContext distingue cet initiateur et le premier acteur de placement. `Order.customer_id` et `OrderPlacement.customer_id` peuvent donc encore désigner le créateur historique du panier, même révoqué. L’acteur courant autorisé qui passe la commande est conservé dans `OrderContext.placed_by_actor_type/id` : ne pas utiliser les autres champs comme preuve de son identité. La recette intégrée a repris le panier créé par B avec son collègue A après révocation de B, puis vérifié ces trois valeurs en base. Une commande marchande peut n'avoir aucun Customer : aucune personne artificielle n'est créée pour représenter Company.

L'attachement répété à la même Company renvoie le contexte existant. Une réattribution à une autre Company est refusée. Le snapshot et l'initiateur ne sont pas écrasés lors d'un retry ; un acteur absent peut être initialisé une seule fois sous verrou. Utiliser les méthodes d'attachement plutôt que des CRUD pour conserver ces garanties.

Le snapshot version 1 contient l'identité Company (`id`, `name`, `slug`, `currency_code`), les adresses natives de transaction et `contact_email`. Lignes, taxes, captures, remboursements et stock restent natifs. Modifier Company ou ses adresses ne réécrit pas une commande placée. Pour un Draft, le snapshot d'attribution date de la création ; les coordonnées/montants courants restent ceux de l'Order draft.

Une suspension bloque les prochains actes acheteur ; les commandes et actions marchandes restent disponibles selon les droits natifs. Révoquer un Buyer ne supprime pas l'historique. Retirer Company d'un groupe modifie les prochains recalculs, pas les montants d'une Order placée. Aucun DELETE public de Company transactionnelle n'est fourni.

## Gel d'achat du panier

CartHold est un gel générique : Core ne dépend d'aucun module détenteur (proposition ou autre). Le couple `holder_module` + `holder_ref` identifie le détenteur ; seul ce couple fait progresser sa ligne. L'état d'achat exposé vaut `open` (aucune ligne ou ligne `released`), `held` (`pending`) ou `transferred` (`committed`).

- `company_id` (texte indexé, sans FK ni link Query) est vérifié contre CartContext dans la transaction : un panier sans attribution ou attribué à une autre Company est refusé (403), une Company absente donne 404.
- Un autre détenteur sur une ligne `pending` reçoit 409 `cart_held`. Le même détenteur rejoue sans nouvelle écriture (`created:false`), y compris après commit.
- `committed` est terminal : ni release, ni nouveau gel (409 `cart_transferred`).
- Une ligne `released` est reprise en place par un nouveau détenteur (`created:true`, même ID) ; l'unicité vivante sur `cart_id` reste vraie. Un commit après release donne 409 `cart_hold_released`.
- Chaque transition prend le verrou consultatif `b2b-cart:{cart_id}` puis relit la ligne ; l'index unique partiel protège aussi contre un INSERT concurrent.

Comme pour les autres modèles Core, les CRUD générés par `MedusaService` (`createCartHolds`, `updateCartHolds`, `deleteCartHolds`…) sont des primitives backend de confiance, sans route HTTP. Ils n'appliquent pas ces invariants. Le code serveur pose un gel par `holdCompanyCart` sous le verrou `cart_id`. Il fait progresser ce gel par `commitHold` et `releaseHold`, et le lit par `getPurchaseState`. Il mute un panier B2B par les wrappers Core sous verrou ou par les mutateurs natifs à hook ([extensions](extensions.md), [sécurité](security.md#gel-dachat-et-ordre-des-verrous)). La migration `Migration20261116120000` est écrite à la main et additive ; elle ne réécrit aucun panier existant, qui reste `open`. Le module distribue son snapshot ORM avec les migrations. Avant de générer une nouvelle évolution de schéma, comparer ce snapshot, les modèles et une base migrée de test ; ne pas accepter une migration qui supprime les gels ou journaux existants.

## Données personnelles

Les IDs Customer/User, noms, adresses, contacts de transaction et snapshots peuvent constituer des données personnelles. L'index Company contient des projections de contacts de membres actifs pour la recherche marchande ; ces champs internes ne sont pas retrievables ni destinés au Store. Les réponses restent privées. Core ne fournit pas une politique universelle de rétention, d'anonymisation ou de purge légale : l'exploitant définit sa durée, ses accès et ses exports, en conservant les obligations applicables aux commandes. Une révocation ou suppression logique n'efface pas automatiquement les snapshots, sauvegardes ou logs.

## CartDraftPreparation

Core-owned `b2b_cart_draft_preparation` records Company/cart/merchant, reserved unique native draft ID, request hash, copy/transfer mode, state and a JSON source snapshot. IDs derive from the idempotency scope; the raw key is not a lookup grant. Source contact/address data follows the same retention and backup policy as the cart/order. Migration20261124120000 adds only this table and its indexes. Its down migration deletes this journal; it does not undo created orders or committed cart holds. Rollback therefore requires reconciliation, not simply dropping the table. Never remove the journal while unfinished transfers depend on it.

`CartDraftPreparation.state` ne remplace pas l’intégrité des écritures natives : une Order existante avec journal non `ready` reste à rapprocher et le rejeu refuse par `needs_recovery`. Un résultat `ready` exige un reçu serveur d’achèvement v1, une attribution et un placement intègres, et, en mode `transfer`, un gel terminal cohérent. Le reçu constate la fin du workflow, le traitement initial des promotions et le commit du transfert ; il est écrit atomiquement avec `ready`. Les promotions peuvent ensuite évoluer légitimement. Un `ready` historique sans ce reçu n’est pas assimilé à une réussite et nécessite un rapprochement opérateur, sans migration automatique. La sélection `customer_id` optionnelle désigne un Buyer actif et fait partie de l’identité de requête ; elle ne réécrit pas le créateur du panier. Aucun effacement de journal ou gel ne constitue une annulation native.
