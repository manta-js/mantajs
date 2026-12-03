# Migrations, exploitation et performances

[Référence](index.md) · [Installation](installation.md) · [Sécurité](security.md)

## Migrer une base neuve ou conservée

L'installation neuve applique les migrations du module et des links via `npx medusa db:migrate` dans l'application. Sur une base existante, identifier d'abord versions source/cible, tables, contraintes et plugins consommateurs. Arrêter les écritures pendant la fenêtre choisie, sauvegarder, restaurer en isolation puis répéter le même upgrade. Ne pas considérer un build comme une preuve de migration.

| Migration | Effet à prendre en compte |
| --- | --- |
| `Migration20261027224428` | Tables initiales du domaine et contraintes d'attribution. |
| `Migration20261030122036` | Évolution du domaine/Admin et protection de la facturation singleton. |
| `Migration20261103121000` | Groupes/appartenances, metadata, origines, acteur de placement et snapshot_version ; OrderContext.customer_id devient nullable. Anciens contextes = legacy. FKs Company NOT VALID pour conserver les anomalies historiques. |
| `Migration20261103180000` | Metadata d'adresse, booléen is_default_shipping et index unique partiel de livraison par défaut. |
| `Migration20261104103000` | **Supprime Company.email et Company.phone.** Le rollback recrée les colonnes vides, sans restaurer les valeurs. |
| `Migration20261116120000` | Table `b2b_cart_hold` et unicité vivante du gel par panier ; additive, les paniers antérieurs restent ouverts. |
| `Migration20261118120000` | Table `b2b_commerce_setting` du mode commerce. Le rollback supprime le réglage. |
| `Migration20261118130000` | Table `b2b_order_placement` des placements Company. Le rollback supprime les placements. |
| `Migration20261202230000` | Retire uniquement la table d’affectations informatives `b2b_sales_representative`, sans `CASCADE`. Le rollback recrée son schéma vide ; il ne récupère pas les affectations. |
| `Migration20261118160000` | Colonne `order_id` et index unique partiel : le placement lié reste l'origine Company durable de sa commande. Le rollback retire ce lien ; les commandes déjà attribuées restent classées par leur attribution. |

La migration `Migration20261124120000` ajoute le journal `b2b_cart_draft_preparation` des opérations Cart→Draft et ses index. Son rollback supprime le journal mais ne défait ni le draft natif créé, ni le gel transféré : rapprocher les opérations avant tout retour arrière.

Les coordonnées Customer, téléphones CompanyAddress et snapshots existants ne sont pas supprimés par la dernière migration. Si les anciennes coordonnées générales sont nécessaires, les exporter avant migration puis décider explicitement de leur destination ; ne pas les injecter arbitrairement dans un contact de commande.

Le script de migration applicatif `create-b2b-policies` complète ces migrations de données lorsque RBAC est disponible. Il crée les policies CRUD B2B, sans rôle ni octroi ; il est sans effet sans module RBAC. Si ce module est ajouté ultérieurement, suivre la commande explicite dans [installation](installation.md).

Exemple de sauvegarde PostgreSQL : fournir uniquement l'URL de la base autorisée à sauvegarder, garder le fichier et ses credentials hors logs/repo. Cette commande ne restaure ni ne modifie les données.

```sh
umask 077
pg_dump --format=custom --file=medusa-before-core.dump "$MEDUSA_DATABASE_URL"
```

Répéter la restauration dans une **autre base vide** autorisée via `pg_restore --dbname="$RESTORE_DATABASE_URL" medusa-before-core.dump`, puis migrer cette copie avec la configuration de test. Vérifier volumes, IDs, contacts historiques, attributions, commandes personnelles et plugins hors périmètre avant/après. Une sauvegarde non restaurée en répétition ne prouve pas la reprise.

Avant la suppression des contacts, une exportation SQL ciblée peut utiliser `SELECT id,email,phone FROM b2b_company` dans cette version source, puis un export CSV privé. Après suppression ces colonnes n'existent plus : leur rollback n'est pas une récupération des données. Le responsable définit rétention, chiffrement et suppression des exports.

Le rollback de `Migration20261103121000` refuse de rétablir customer_id NOT NULL tant que des Orders marchandes sans Customer existent ; ne pas inventer de Customer pour le faire passer. Il retire groupes/provenances/acteurs et peut perdre leurs données. Le rollback des champs d'adresse retire aussi metadata et défauts. Pour revenir réellement à un état sauvegardé, restaurer une copie complète et contrôler les écritures intervenues depuis ; une restauration aveugle peut perdre ces écritures.

Inspecter les anciennes FKs NOT VALID, réparer explicitement les anomalies et valider les contraintes appropriées. Une absence de validation n'autorise pas à supprimer les lignes historiques. Les données de base et la recherche peuvent nécessiter une réindexation après migration.

## Retirer les anciennes affectations marchandes (1.0.2)

La migration `Migration20261202230000` supprime uniquement `b2b_sales_representative`. Les migrations historiques restent inchangées. Ces affectations étaient informatives : leur retrait ne crée ni ne retire de droits d’achat ou de permissions User. Company, Buyer, adresses, attributions Cart/Order et identités natives User/Customer restent en place. Les anciens links étaient read-only : aucune table de jonction native supplémentaire n’est à supprimer.

Avant l’upgrade, réaliser et restaurer en isolation la sauvegarde complète décrite ci-dessus. Si l’information doit être conservée séparément, exporter aussi les lignes de `b2b_sales_representative` dans un emplacement privé. Appliquer ensuite l’upgrade sur la copie synthétique et comparer les IDs, champs et volumes Company/Buyer/User/Customer et les attributions avant/après. Vérifier que les anciennes routes d’affectation répondent 404 et que la page Company conserve ses employés, adresses et commandes.

La suppression utilise le comportement PostgreSQL RESTRICT : une dépendance externe inconnue fait échouer la migration, elle n’est pas supprimée en cascade. Identifier et migrer explicitement ce consommateur avant de reprendre. Le rollback recrée une table vide avec ses index et sa FK Company ; les affectations supprimées ne réapparaissent pas. Leur récupération passe par la sauvegarde vérifiée, en rapprochant les écritures intervenues depuis.

## Recherche Company

`b2b_company` est un index Search privé de l'Admin. Il projette noms, localisation de facturation et contacts de membres actifs. Les champs normalisés, contacts et IDs inverses internes sont non retrievables. Ne pas l'ajouter aux entités accessibles par Store.

La recherche globale des deux Admins utilise l’index Company via le comportement natif lorsque cet index est configuré et accessible. Les commandes, clients, listes de prix et promotions sont traités par le Core via `query.graph` avec le prédicat de segment, avant le total et la pagination. Voir [Admin segmentation](segmentation.md#global-search).

La recherche par défaut privilégie les résultats exacts tous termes, puis le fuzzy sur noms textuels quand aucun résultat précis n'existe ; e-mail et recherches purement numériques ne doivent pas devenir des identités approximatives. La normalisation d'accents/casse ne modifie pas les données métier. Les CompanyGroups utilisent leur recherche CRUD par nom.

Les événements Company/adresse/Buyer/Customer actualisent l'index. Configurer les workers et le provider Search, puis utiliser les outils natifs de gestion des index de l'application pour la migration/initialisation. Pour une réindexation explicite, créer dans **l'application consommatrice** `scripts/reindex-b2b.ts` :

```ts
import { Modules } from "@medusajs/framework/utils";
import type { ExecArgs } from "@medusajs/framework/types";
export default async function ({ container }: ExecArgs) {
  await container.resolve(Modules.SEARCH).reindex({ index: "b2b_company" });
}
```

Puis `npx medusa exec ./scripts/reindex-b2b.ts`. L'application doit disposer de son provider et du schéma d'index adaptés. L'index peut être éventuellement cohérent ; droits d'achat et attribution restent lus depuis le domaine. Cloud Search ou un autre provider nécessite sa propre recette.

## Providers et événements

| Service | Responsabilité de l'application |
| --- | --- |
| PostgreSQL | Persistance du domaine/contraintes ; sauvegarde, restauration et volumes. |
| Workflow et locking | Exécutions persistées, reprise et verrous partagés cohérents entre instances. |
| Event bus / workers | Livraison et traitement des événements, retries et rattrapage. |
| Search | Index privé, migrations/reindex, consommation d'événements. |
| Cache | Clés sensibles au contexte et invalidation ; réponses privées conservées. |
| Payment / Fulfillment / Tax | Providers natifs configurés, credentials de test puis qualification spécifique. |
| Notification / File | Exports asynchrones, stockage accessible et privé, notifications/destinataires. |

Un provider local non durable ne qualifie pas un déploiement multi-instance. Le relais `order.placed` vers `b2b.order.placed` utilise un event_id stable de commande ; la livraison peut être répétée. Un subscriber garde une trace durable de l'effet pour cet event_id. Dédupliquer aussi chez le fournisseur externe, avec une clé stable et les mêmes paramètres après réponse perdue. Un bus non durable peut perdre l'événement lors d'un crash : documenter rattrapage/rapprochement et utiliser le profil de production réellement annoncé.

Ne pas ajouter un second hook sur ceux possédés par Core. Les workflows Company et adaptateurs privés doivent être requalifiés à chaque montée de version, y compris promotions, prix de quantité et livraison. Les opérations natives de paiement/retour/remboursement restent des effets réels dans une application branchée sur de vrais providers.

## Reprendre un workflow après arrêt du processus

`store: true` demande la conservation de l'exécution au provider workflow configuré ; avec le provider par défaut en mémoire, cela ne constitue pas une persistance durable après arrêt du processus. Il ne garantit pas qu'un processus mort reprenne tout seul. Distinguer la transaction workflow persistée, le résultat métier et la réponse HTTP reçue. Après une perte de réponse, lire Cart/Order, attribution et paiement avant de rejouer une création ; un HTTP 200 sans résultat n'est pas une preuve de finalisation.

Si le processus meurt pendant un step, la transaction peut rester en `invoking` avec un step `waiting_response`. Relancer seulement `.run({ input, context: { transactionId } })` sur la même transaction ne relance pas nécessairement ce step. L'opérateur backend autorisé inspecte l'exécution conservée, identifie la clé d'idempotence exacte du step interrompu, puis utilise le `retryStep` public du workflow ; voir [exemple d'extension](extensions.md). Ne pas inventer une clé à partir du seul ID de panier, ni exposer cette commande de reprise au Store.

Avant cette reprise, confirmer que l'ancien processus ne travaille plus, contrôler les effets déjà persistés et l'état des verrous du provider. Réutiliser la même transaction et les mêmes données ; suivre le worker de reprise jusqu'à l'état final, puis vérifier unicité de l'Order, du contexte, de l'acteur initial, des réservations et des effets de paiement. La présence d'une demande de retry ne prouve pas son exécution. En échec, inspecter les compensations et rapprocher les effets natifs avant toute nouvelle tentative.

Un retry HTTP du checkout après réponse perdue et la reprise d'un step après mort du processus sont deux scénarios distincts. Les clés d'idempotence du PSP et du subscriber restent nécessaires. Aucune reprise automatique universelle ni livraison exactement une fois n'est promise ; tester le profil workflow/locking/event bus et le point d'interruption effectifs. La preuve Redis de la [baseline](verification.md) concerne uniquement le subscriber après commit checkout. La campagne Medusa 2.23.0 a aussi interrompu le backend et Redis avant création de l'Order, puis rejoué le checkout HTTP après redémarrage : une seule commande a été persistée, y compris après un second rejeu. Cette recette utilise le moteur workflow par défaut en mémoire et crée un nouveau parent SDK à chaque requête HTTP. Elle ne qualifie ni la reprise du même `transactionId`, ni les checkpoints d'un moteur workflow Redis/PostgreSQL persistant ; ces configurations exigent une recette dédiée avant adoption.

Après une compensation de checkout, vérifier aussi `Payment.canceled_at` : une session native peut encore porter le statut `authorized` alors que son paiement a été annulé. Core refuse alors un nouveau checkout du panier non complété avec `400 invalid_data`. Renouveler les sessions par `POST /store/b2b/companies/:company_id/carts/:cart_id/payment-sessions` avec le provider adapté, puis compléter à nouveau. Vérifier que le nouveau paiement est autorisé et non annulé ; un HTTP 200 ou le seul statut de session ne suffit pas.

Le Core conserve des checkpoints aux frontières de placement et de réservation. Dans cette édition ciblant Medusa 2.23.1, son adaptateur local `persisted-native-step` sérialise aussi les états de compensation des sous-workflows synchrones dans le checkpoint parent, puis restaure leurs transactions pour appeler la compensation native. Les enfants natifs sans `store: true` ne disposent pas de leur propre état durable chargé par le SDK. Cette conservation ne prouve pas une reprise automatique après arrêt brutal du processus ; les tests de compensation et de rejeu qualifient uniquement leurs points d’interruption effectifs. Cet adaptateur ne remplace pas les opérations natives et ne configure pas globalement leur rétention. Il dépend du SDK qualifié et demande une requalification lors d'un changement natif. Ces états incluent les données natives nécessaires à la compensation : leur taille croît avec le panier et les hooks. Surveiller taille des checkpoints et exécutions retenues ; ne pas purger une exécution encore susceptible d'être compensée.

Avant une mise à jour de Core, du SDK ou des hooks, arrêter les nouvelles écritures, terminer ou rapprocher les exécutions en cours, sauvegarder puis déployer. Reprendre une transaction avec une définition ou des handlers différents n'est pas qualifié. Un nouveau correctif ne répare pas des données de reprise déjà perdues par une ancienne exécution. Les arrêts pendant une compensation, les sous-workflows asynchrones ajoutés par extension et les coupures à l'intérieur d'une transaction ORM ou d'un PSP demandent leurs propres épreuves.

## Performances et limites de volume

Les listes Orders B2C/B2B et la liste Admin Draft Company filtrent désormais l'attribution dans PostgreSQL par `EXISTS`/`NOT EXISTS`, avant count et pagination natifs. Les compteurs Companies sont agrégés côté base ; les détails de toutes les commandes ne transitent pas pour afficher un compteur. Ces sélections exigent que les tables Order et Core résident dans la même base PostgreSQL. Les modules externalisés dans des bases distinctes nécessitent un adapter spécifique et ne font pas partie de ce profil.

Les exports CSV conservent une description sérialisable du périmètre et reconstruisent le prédicat à chaque page, avec un curseur d'ID stable. Ils utilisent les projections Order, File et Notification natives, protègent les cellules CSV et suppriment les fichiers incomplets en cas d'échec. Leurs workflows internes sont `b2b-export-scoped-orders` et `b2b-export-scoped-customers` ; une reprise ne persiste aucun identifiant éphémère de fragment SQL.

`companyOrderIds` reste disponible pour les intégrateurs qui demandent explicitement l'ensemble des IDs ; sa consommation mémoire croît avec l'historique. Les listes Orders, Draft Company et leurs exports paginés ne doivent pas passer par cette collecte. Les listes de paniers utilisent également un prédicat SQL d'attribution. La sélection des Companies d'un groupe applique l'appartenance en base avant count/pagination, sans matérialiser toutes les Companies du groupe.

La baseline source `a346bfdd0ddd0395859c71e5708b372c3c52417d` avait encore une collecte exhaustive pour la liste Draft et les Companies d'un groupe. Leur remplacement par des prédicats SQL fait partie des corrections postérieures à cette baseline ; les résultats de volume de la baseline ne constituent pas une qualification de ces corrections ni d'une nouvelle archive.

`getCompanyGroupIds` collecte les audiences actuelles d'une seule Company : son coût dépend de leur nombre, pas de tout l'historique des Orders. Ne pas tronquer ces appartenances pour masquer le coût, car cela changerait prix et promotions. L'indexation Company peut encore charger tous les contacts d'un batch de Companies ; les options de filtres peuvent parcourir les valeurs distinctes du périmètre complet. Le Core ne publie pas de plafond de volume ou de SLA universel.

Avant adoption, fixer des volumes représentatifs et un budget mesurable : Companies, Buyers/Company, groupes, paniers actifs et Orders historiques ; page initiale et page profonde ; utilisateurs concurrents. Mesurer sur la même base et le même provider : latences p50/p95/p99, erreurs, nombre/durée de requêtes, mémoire et travail de l'event bus. Séparer cache froid/chaud et instrumentation. Mesurer catalogue, annuaire, listes B2C/B2B, prix, checkout et export ; relever le coût croissant avec 1k/10k/100k contextes lorsque ces volumes concernent la cible.

Comparer baseline et candidat avec le même protocole. Un benchmark isolé ne prouve pas une amélioration ni un seuil. Ne pas tronquer les IDs à une première page pour faire disparaître le coût : un adapter de sélection/index doit préserver attribution, droits et count. Les budgets spécifiques sont approuvés pour l'application cible puis rejoués sur son artefact exact.

### Campagne mesurée Medusa 2.23.0

Le candidat runtime `f020fa1a93862e9549bc1aebe7c0b25693d61795` a été mesuré sur Node24.14.1/PostgreSQL16, un worker de benchmark limité à1536MiB et100%CPU. Chaque mesure HTTP chaude comprend5chauffes puis40échantillons ; caches PostgreSQL/OS non purgés. Les chiffres suivants sont des observations locales, pas un SLA ni une qualification Cloud.

| Surface et jeu synthétique | Résultat observé |
| --- | --- |
| Orders globaux :100000Orders natifs complets et100000Companies | p95 419,79ms ;14requêtes SQL, dont une attribution en batch en plus du natif. Aucun échec HTTP. |
| Hydratation Orders comparée : mêmes20IDs et11champs natifs | Trois mesures Core14/14/14 et natif13/13/13 ; projection native identique après retrait des seuls champs Company ajoutés. |
| Annuaire :100000Companies, véritable index Search PostgreSQL et10000Orders complets | p95 285,82ms ;4requêtes SQL. La page20 inclut9981Orders sur une Company et1Order sur chacune des19autres. |
| Carts :100/10000/100000paniers attribués |12requêtes SQL indépendantes des tailles de page1/20/100 ;p95 sous500ms. Preuve sur candidat7, backend Core source/compilé/types/schéma identique jusqu’au candidat10 ; aucune preuve UI héritée par cette égalité. |

Le budget Orders initial de10requêtes absolues a échoué et reste consigné comme tel. Une revue indépendante a conduit à un budget versionné sur Medusa2.23.0 : surcoût Core global <=2 au-dessus de l’hydratation native mesurée, sans réduire les champs ni les objets natifs. Le chemin mesuré ajoute1requête ; le fallback d’un snapshot sans nom peut en ajouter une deuxième et n’est pas présenté comme exercé dans cette campagne. Une route limitée à une Company ajoute son contrôle d’existence, comptabilisé séparément (15SQL observés pour une Order).

Le comparateur natif filtre les20IDs retournés et son count vaut20 ; sa latence n’est donc pas une baseline équivalente à la sélection globale/count de100000Orders. Il prouve l’égalité de projection et le surcoût SQL, pas un gain de latence. Le profil d’annuaire dense est séparé de la campagne Orders : il ne qualifie pas100000Orders concurrents avec cet index. L’ancienne tentative conjointe avait échoué à l’admission disque avant les mesures HTTP ; elle n’a pas été réétiquetée comme succès. Pour votre application, rejouer avec vos densités, filtres, pages profondes, concurrence et providers.

## Diagnostic et monitoring

| Symptôme | Vérifier |
| --- | --- |
| Company absente de l'annuaire | Index/schéma, worker, événements, réindexation et filtres ; ne pas accorder des droits depuis le résultat Search. |
| 401/403 Store | Token Customer, appartenance actuelle, statut Company, ressource et clé/canal. |
| Prix B2B incohérent | Devise/région/canal, groupes actuels, règle commerciale, Customer de calcul, orchestrations Company et collisions de hooks. |
| Contact requis | E-mail explicite du panier/Draft et téléphone de livraison, pas Company.email ni e-mail déduit de session. |
| Draft non convertible | Company active, devise, contact, état natif, stock et édition en cours. |
| Export sans téléchargement | Worker workflow, File/Notification, droits et URL publique/privée du provider. |
| Doublon d'effet subscriber | event_id/clé externe, stockage durable de déduplication, retries et perte de réponse. |
| Dashboard incohérent | Reproduire avec rôle/filtre/date/locale/état vide et effet des listes/export natifs B2C. Une liste correcte ne prouve pas les agrégats du dashboard. |

Surveiller erreurs refusées/inattendues, durées workflow et verrous, backlog/retries événements, fraîcheur Search, ressources DB, création/réservation/paiement et échecs d'exports. Garder correlation ID, Order/Company ID et event_id sans publier tokens ni contacts. Exercer arrêt du processus pendant l'écriture et reprise avec les providers choisis. Rejouer les contrôles sensibles au temps et la sauvegarde/restauration avant diffusion.

## CartDraftPreparation : diagnostiquer une opération partielle

Inspecter le journal et l’Order native réservée par son ID, avec un accès backend privilégié et audité. Les écritures natives et le journal ne constituent pas une seule transaction atomique.

| État observé | Comportement et action |
| --- | --- |
| Réponse perdue après `ready`, invariants intacts | Le rejeu exact retrouve le même `draft_order_id`, sans seconde création. |
| Order native existante et journal non `ready` | Refus HTTP409, avec état de préparation `needs_recovery`. Le même marchand et la même clé ne finalisent pas automatiquement l’opération. |
| Journal `ready`, reçu v1 absent, attribution/placement ou gel de transfert incohérents | Refus de retourner un succès ; rapprocher les écritures, jamais se fier au seul libellé `ready`. |
| Draft réservé supprimé logiquement | Il n’est pas recréé silencieusement. |
| Création native incertaine en mode transfer | Conserver le gel et le journal ; ne pas rouvrir le panier au risque d’un second achat. |

Le contrôle d’intégrité d’un résultat exige un reçu serveur d’achèvement v1, l’attribution Company, l’acteur/placement attendu et, pour transfer, un gel terminal cohérent. Le reçu est écrit atomiquement avec `ready` après réussite du workflow natif, traitement initial des promotions et commit du transfert. Une promotion modifiée ou supprimée légitimement après création ne rend pas le reçu invalide. Il ne répare pas les données. Ne pas passer le journal à `ready`, libérer un gel ou supprimer le draft depuis un script improvisé. Une procédure de rapprochement autorisée doit établir l’état natif, les écritures effectuées, les données à conserver et la correction éventuelle ; sauvegarder puis éprouver cette procédure sur une copie isolée.

Le produit ne fournit ni sweeper, ni réparation automatique, ni reprise par un autre marchand. Le listing `/admin/b2b/carts/:id/draft-preparations` sert au diagnostic autorisé. Le mode, la clé et l’éventuel `customer_id` d’origine restent nécessaires à l’identification de l’opération ; une nouvelle clé n’annule pas une création précédente. Tester interruption, rejeu, incohérences injectées et conservation du gel avec la composition effectivement installée.

### Anciennes préparations `ready`

Les journaux des anciennes versions peuvent porter `ready` sans reçu serveur d’achèvement v1. Ils sont refusés par HTTP409, avec état de préparation `needs_recovery` : leur ancien statut ne prouve pas que le workflow avait terminé. Il n’existe pas de migration qui certifie ces opérations automatiquement. Inventorier et rapprocher ces journaux avant upgrade ; une procédure opérateur autorisée doit établir les effets réels avant toute correction. Ne pas injecter un reçu pour contourner ce refus.
