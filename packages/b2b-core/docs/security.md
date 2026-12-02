# Sécurité et modèle de confiance

[Référence](index.md) · [API](api.md) · [Extensions](extensions.md)

Les frontières sont l'identité native, l'appartenance Company courante et l'attribution durable de la ressource. Une clé publiable limite le canal mais n'est pas une autorisation Company. Un Customer membre ne devient pas un marchand ; un SalesRepresentative affecté n'acquiert pas une ACL restrictive par portefeuille.

## Contrôles à préserver

Store exige authentification Customer et Buyer actif d'une Company active. Les routes par ID contrôlent la ressource dans ce compte ; les sélections restreignent avant count/pagination. Les marqueurs B2B et identités libres fournis par le client sont refusés. Les CustomerGroups personnels ne sont pas copiés vers les conditions Company. Le contact de commande explicite est distinct de la personne connectée.

Les garde-fous concernent aussi les voies natives : accès direct aux paniers/Orders/collections attribués, liste personnelle, expansions de relations, complétion et conversion Draft. Les mutations HTTP génériques des workflows Core et des natifs de panier sans garde sont refusées ([gel d'achat](#gel-dachat-et-ordre-des-verrous)) ; les routes dédiées et les appels backend publics autorisés restent disponibles. Ajouter une nouvelle route, une API d'exécution ou une expansion exige de réexaminer ces contrôles ; le nom d'une route ou d'un workflow ne lui donne pas une ACL universelle.

Les appels backend aux CRUD, sélections et workflows sont privilégiés. Leur adaptateur authentifie et autorise le marchand/système, valide les entrées et transmet uniquement le Customer authentifié lorsque requis. `selectCompanyOrders` et `getCompanyCommercialContext` ne font pas ce travail à sa place.

## Autorisation marchande

Les API B2B utilisent l'authentification native User. Dans la version cible Medusa 2.23.1, l'autorisation native passe par `authorize()` et ses ressources enregistrées ; une propriété déclarative `policies` seule ne constitue pas ce contrôle. Le candidat doit enregistrer/migrer ses ressources `b2b_company` et `b2b_company_group`, avec les ressources natives order/price_list/promotion/customer et les opérations requises. Conserver les privilèges administratifs nécessaires au bootstrap sans inventer un bypass de test en production.

Le script `create-b2b-policies` crée les huit policies CRUD de ces deux ressources lorsque le module RBAC est disponible ; sans lui, il ne fait rien. Il ne crée aucun rôle ni octroi. [Installation](installation.md) donne la commande de rattrapage si RBAC est activé après la migration initiale et l'import TypeScript des ressources.

Le module Enterprise/RBAC et sa licence sont optionnels dans l'application ; leur fonctionnement réel n'est pas annoncé qualifié sans preuve sur ce profil. Vérifier un User autorisé, un autre refusé et une clé API au périmètre approprié. L'authentification Admin seule n'est pas une preuve de droits fins en environnement Enterprise. Les intégrateurs qui exigent une isolation des marchands doivent fixer et tester leur politique avant adoption.

## Mutations, reprise et événements

Les uniques/verrous transactionnels protègent facturation, défaut de livraison, couples d'appartenance et attribution. Les workflows natifs portent calculs, stock, paiement et compensation. La frontière checkout protège la finalisation et le premier acteur de placement. Une révocation survenant pendant un paiement ne promet pas son annulation atomique ; gérer le rapprochement selon le PSP et les workflows effectifs.

### Gel d'achat et ordre des verrous

Un panier B2B gelé (`held`) ou transféré (`transferred`) refuse toute mutation acheteur avec 409 `cart_held` ou `cart_transferred` ; les lectures (`GET`, `requireCart`) restent disponibles. Le contrôle d'état est un instantané : il ne protège que s'il est lu sous le verrou qui sérialise la mutation. Les contrôles de gel, transfert, isolation et rejeu de la campagne historique 2.23.0 ne constituent pas une qualification générale du port 2.23.1 ; voir la [matrice de qualification](compatibility.md). Les noms `cart_held` et `cart_transferred` sont des diagnostics internes : le reçu historique du gestionnaire HTTP natif 2.23.0 montre la normalisation du code des conflits409 en `invalid_state_error` ([API](api.md#authentification-erreurs-et-concurrence)).

| Surface | Point de contrôle |
| --- | --- |
| Mutateurs natifs `addToCart`, `updateCart`, `updateLineItemInCart`, `addShippingMethodToCart`, `updateCartPromotions` | Hook `validate`, exécuté après l'acquisition native du verrou `cart_id`. Seuls les paniers liés par CartContext ou marqués `metadata.b2b_context` sont lus ; un panier B2C n'est jamais gelé. |
| `completeCart` natif (hook validate B2B existant) | Même contrôle, sauf si une commande existe déjà pour le panier (rejeu après complétion). |
| `b2b-complete-company-cart` | Verrous `b2b-checkout:{cart_id}` puis `cart_id` brut (`executeOnSubWorkflow:true`), acquis avant refresh/préparation et libérés dans l'ordre inverse. Contrôle dans la préparation. Les sous-workflows natifs (refresh, completeCart) sautent leur propre acquisition du même verrou et ne la répètent pas. |
| Attachement Customer du panier | Contrôle sous le verrou `cart_id` du workflow, après le refus d'un panier complété. |
| Wrappers Core `b2b-delete-company-cart-items`, `b2b-update-company-cart-taxes`, `b2b-update-company-payment-session`, `b2b-create-company-payment-collection`, `b2b-create-company-cart-payment` | Acquièrent le verrou `cart_id` brut, puis contrôlent accès Buyer, état d'achat, panier non complété, ligne, contact ou session de paiement dans un step sous ce verrou. Ils appellent ensuite le natif par `runAsStep` : en sous-workflow, il saute son propre verrou. La libération suit la fin du natif ; un échec compense le natif puis libère le verrou. |
| `refreshCartItems` natif | Hook `setPricingContext`, après son verrou `cart_id` et avant toute écriture. Il couvre aussi les mutateurs qui le composent, dont `deleteLineItems` : la suppression déjà faite est compensée. |
| `updateTaxLines` natif | Hook `setTaxLineContext`, après son verrou `cart_id` et avant l'écriture des taxes. Il ne renvoie aucun contexte : le contexte de taxe natif est inchangé. |
| Adaptateurs Store `C/carts/:cart_id/...` en POST/DELETE | `requirePurchasableCart` avant le workflow, pour une erreur rapide sans écriture. Pour suppression de ligne, paiement, session, collection et taxes, le wrapper refait le contrôle sous verrou. |

Ordre d'acquisition à conserver dans toute extension : `b2b-checkout:{cart_id}` → `cart_id` brut → verrous propres au détenteur, du plus large au plus fin (par exemple `cart-transfer:{cart_id}` puis `proposition:{id}` ; Core ne prend aucun de ces deux derniers en T1). Le verrou consultatif PostgreSQL `b2b-cart:{cart_id}`, pris dans la transaction du module, sérialise les transitions CartHold et l'attribution du panier ; il est toujours le plus interne. Un détenteur qui pose un gel passe par `holdCompanyCart` en tenant le verrou `cart_id` : sans lui, une mutation ou une complétion concurrente peut s'intercaler entre ses contrôles et l'écriture du gel.

Les wrappers ne sont pas stockés : un rejeu HTTP lance une nouvelle exécution qui reprend le verrou et refait les contrôles. Le TTL de leur verrou vaut 30 s. Pour le paiement, refresh, collection et session PSP forment une seule unité sous un TTL de 120 s, celui de la complétion native. Si un step échoue, toute l'unité est compensée, y compris une collection créée par cet appel. Un workflow parent qui compose un wrapper doit lui-même tenir `cart_id` (`executeOnSubWorkflow:true`), sinon le wrapper composé saute son verrou. Un panier gelé ne peut plus être muté ni rafraîchi, même par son détenteur. Un détenteur qui doit le modifier relâche son gel ou passe par une voie dédiée, à concevoir avec lui.

Frontière des workflows HTTP génériques (`POST /admin/workflows-executions/:id/run|steps/success|steps/failure`) : `guardCoreWorkflowMutation` refuse en 403 les workflows Core de confiance, les workflows de politique de la suite et les workflows natifs enregistrés dans le graphe épinglé Medusa 2.23.1. Ce refus inclut `refresh-cart-items` et `update-tax-lines`, même si leurs hooks protègent aussi les appels backend. Seuls `import-products` et `import-products-as-chunks` restent autorisés parmi les workflows natifs. Le refus porte sur l’identifiant du workflow et couvre les espaces personnel et Company, y compris les continuations d’exécutions stockées : utiliser les routes Admin dédiées. Un appel backend `workflow(container).run()` reste sous la responsabilité de l’application ou de son adaptateur. Voir [le contrat exact du runner et des extensions](native-api.md#exécution-générique-des-workflows).

Changement de contrat de reprise HTTP : un opérateur ne peut plus lancer ni poursuivre `complete-cart` ou les natifs de paiement listés par l'API admin générique. Restent intacts : la Store API B2C (`/store/carts/:id/complete`, routes de collection et de session) ; les webhooks de paiement, qui exécutent `processPayment` dans le processus ; les routes Core dédiées. Chemin de reprise fiable : relancer la route dédiée (`.../complete` Store ou Company). Une nouvelle exécution reprend les verrous, rejoue `validate` et renvoie l'Order si elle existe déjà. Sinon, un outil serveur authentifié appelle `retryStep` ([extensions](extensions.md)), après relecture de `getCartPurchaseState` sous le verrou `cart_id`. Aucun secret PSP ni appel direct au fournisseur n'est exposé par ce chemin.

Limites connues : les routes natives `/store/carts/*` et `/store/payment-collections/*` appelées sur un panier ou une collection B2B sont refusées par `nativeGuard`. Le calcul d'une option de livraison (`.../calculate`) n'écrit pas le panier et n'est pas bloqué. `createPaymentSessions` n'a pas de snapshot natif relu dans cette tranche : un éventuel verrou propre sur la collection serait sauté par `runAsStep`, ce que l'exécution doit confirmer. Les CRUD générés par `MedusaService` (`createCartHolds`, `updateCartHolds`…) et les workflows natifs appelés en code backend sont des primitives de confiance, non exposées en HTTP. Le code serveur d'une extension qui écrit un panier B2B passe par `holdCompanyCart` et par les wrappers ou les mutateurs à hook sous verrou ; un appel direct contourne le gel.

Le relais de l'événement natif `order.placed` publie `b2b.order.placed` avec un `event_id` stable pour la commande. La livraison est au moins une fois selon le provider, pas un « exactly once » transport. Dédupliquer les effets externes sur cet identifiant et conserver une clé d'idempotence chez le fournisseur ; un provider local non durable peut perdre un événement lors d'un arrêt. Voir [exploitation](operations.md).

## Données, cache et entrées

Réponses B2B privées et no-store ; les caches ajoutés doivent distinguer B2C/Company/groupes/canal et toute restriction supplémentaire, puis invalider lors de révocation/changement de groupe/adresse. Ne pas mettre les contacts Company ou les tokens dans un cache public. L'index Search privé ne doit pas être ajouté aux entités Store recherchables. Les journaux expurgent tokens, documents, contacts et données de paiement.

Les schémas stricts limitent les champs métier ; ils ne remplacent pas contrôles de volume, rate limiting, protection CORS/CSRF, validation provider et autorisation. Configurer ces protections au niveau de l'application et de son proxy. Core ne fournit pas une promesse universelle de débit ni un mécanisme d'exonération fiscale.

## Épreuve minimale avant exposition

Tester Customer permis, révoqué avec token existant, tiers et ID d'une autre Company sur listes/détails/mutations/exports/paiements, puis voies natives et workflows génériques. Tester le User marchand limité dans le profil RBAC annoncé. Vérifier corps inconnus, IDs forgés, devises/canaux incohérents, cache, retries et concurrence. Les résultats doivent montrer réponse et effets persistés.

Les scans de dépendances, secrets et code sont datés sur le candidat exact. Les contrôles statiques n'établissent pas une absence de vulnérabilité, et les anciens reçus de démonstration ne certifient pas cette version. Les contrôles applicables manquants bloquent la qualification.

### Paiements déjà engagés et durée des verrous

Un hold empêche les nouvelles mutations et la complétion couvertes par les gardes ; il n'annule pas une opération déjà engagée chez un PSP. L'orchestrateur qui détache un panier doit vérifier son éligibilité de paiement sous le même verrou `cart_id` avant de poser le hold, puis la revérifier avant les effets irréversibles. Le module de préparations commerciales refuse les sessions non annulées et les montants autorisés/capturés/remboursés ; Core ne promet pas de neutraliser un webhook fournisseur.

Les TTL natifs restent des bornes d'exécution, pas un fencing de tous les effets externes. Qualifier les timeouts des providers, leurs webhooks tardifs, les reprises et les compensations avant une diffusion. Un test rapide sur PostgreSQL/Redis dans un processus ne prouve ni le comportement au-delà du TTL ni une composition multi-instance durable. Ne pas remplacer les handlers Core réservés : le contrat de composition est décrit dans [extensions](extensions.md).


## Portée des permissions Admin natives

Les API marchandes de ces modules utilisent le guard global `authorizeAdmin` du Core. Avec RBAC natif installé, un contexte `req.rbac_context.scope` non nul est refusé avant le guard natif, sans le vider ni transformer l'acteur. Un droit limité à Company A ne donne donc pas accès aux collections globales, aux paniers ni aux dossiers d'une autre Company. Les marchands de ces API nécessitent les permissions globales documentées. La délégation Admin limitée à une entreprise n'est pas une capacité fournie ; une façade dédiée devrait vérifier ses ressources et ses filtres elle-même. Ce choix ne modifie pas l'isolation Store des Buyers par Company. Sans RBAC, les Users marchands authentifiés restent les administrateurs de confiance de l'application Medusa.

## Préparation Cart→Draft et résultat intègre

Le journal et une Order native existante ne suffisent pas à prouver la réussite. Un journal non `ready` avec une Order déjà créée donne HTTP409, avec état de préparation `needs_recovery`, y compris au même marchand avec la même clé ; Core ne finalise pas automatiquement cette opération. Un journal `ready` doit posséder un reçu serveur d’achèvement v1, une attribution Company, un placement et, en mode transfer, un gel terminal cohérents. Le reçu, écrit atomiquement avec `ready` après les opérations de création, constate aussi le traitement initial des promotions ; il n’interdit pas leur modification/suppression légitime ultérieure. Un ancien `ready` sans reçu v1 donne HTTP409, avec état de préparation `needs_recovery` et ne reçoit aucune migration de réussite automatique. Le refus protège d’un résultat partiel et d’un second achat ; il n’accorde aucune permission de réparation. Conserver les preuves, le journal et le gel pendant le rapprochement. Voir [exploitation](operations.md#cartdraftpreparation--diagnostiquer-une-opération-partielle).
