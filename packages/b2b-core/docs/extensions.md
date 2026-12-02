# Services, fonctions et extensions

[Référence](index.md) · [Sécurité](security.md) · [Données](data.md)

Utiliser les sous-chemins publics du package, sans alias vers les sources du monorepo. Les exports de `package.json` et les déclarations adjacentes au JavaScript compilé définissent la surface effectivement distribuée. Les noms `/steps` et `/workflows` sont historiques : plusieurs exports sont des fonctions async ordinaires, pas des objets `createStep` composables avec `runAsStep`.

## Frontières d'autorisation

Les helpers de sélection, Query et CRUD sont des primitives backend privilégiées. L'appelant authentifie/autorise le User ou système avant de les utiliser. Un `customer_id` contenu dans un corps JSON ne prouve aucune identité. Un contrôle Company ne réalise pas automatiquement une restriction supplémentaire par auteur, département ou budget.

| Export depuis `@mantajs/core/workflows` | Contrat |
| --- | --- |
| `requireCompany(scope,companyId,customerId?)` | Customer requis à l'exécution : existence native, Company active et Buyer actif, sinon refus ; renvoie Company. |
| `requireCart(scope,companyId,cartId,customerId?)` | Réutilise requireCompany, vérifie attribution et devise ; renvoie Cart natif. Ne limite pas au créateur. |
| `resolveCompanyContext(scope,companyId,actor,operation?)` | actor Customer, User ou system ; buy par défaut, Company active. Pour manage, acteur privilégié autorisé par l'appelant ; ne réexige pas Company active pour un marchand. Retour Company, acteur, contexte commercial. |
| `pricingContext(scope,cartId?,initial?,trustedCustomer?)` | Contexte de calcul ; initial privilégié ou résolution d'un CartContext durable. Contrôle cohérence/état, sans exiger l'appartenance historique du créateur. Ne remplace pas le contrôle de l'acteur HTTP courant. |
| `getCart(scope,id)` | Cart avec lignes/montants/adresses/promotions/paiement ; aucune autorisation à elle seule. |
| `companyAddresses(scope,companyId,shippingId?)` | Copies natives facturation et livraison choisie/défaut/première/facturation de repli. Exige les deux destinations résolues. |
| `pagination(query?)` | Valide limit 1–100 défaut20, offset≥0. |
| `nativeAddress(address)` | Projection des champs d'adresse natifs, sans identifiant de ressource étrangère. |
| `selectCompanyOrders(scope,companyId?,query?,fields?,nativeFilters?)` | Sélection privilégiée non drafts, Company facultative pour le marchand ; intersection des filtres natifs et attributions avant pagination/count ; `{orders,count,limit,offset}` enrichi. |
| `readCompanyOrder(scope,companyId,orderId,customerId?,fields?)` | Détail natif non draft après attribution ; vérifie membre si Customer fourni. Omettre Customer est un usage privilégié. |
| `requireCompanyOrder(scope,companyId,orderId,customerId?)` | Retourne OrderContext ; même distinction d'autorisation, sans lecture Order. |
| `selectCompanyCarts(scope,companyId,query?,nativeFilters?)` | Sélection privilégiée partagée, completed false/true/all ; filtres intersectés avant pagination/count. |
| `orderSelection(query?)` | Pagination/tri et filtres Order autorisés ; n'est pas une ACL. |
| `getCompanyCommercialContext(scope,companyId)` | `{company_id,company_group_ids,commerce_type:"b2b"}` courant, sans autorisation. |
| `withoutPersonalGroups(customer?)` | Copie de calcul avec groups vides ; aucune mutation du Customer persisté. |
| `orderCommercialContext(scope,orderId?,customer?)` | Attribution Order et groupes courants pour opérations marchandes ; compatibilité metadata de drafts legacy uniquement sans contexte durable. |
| `companyPromotionContext(context)` | Fonction synchrone qui retire company_group_ids lorsqu'il est un tableau vide pour le préfiltre Promotion natif ; ne résout ni identité ni attribution et ne donne aucun droit. |
| `prepareCompanyOrderInput(scope,input)` | Prépare Company active, région/devise, Customer éventuel et adresses. Peut préparer un Draft sans contact final ; le workflow Order final impose le contact. |
| `getCartPurchaseState(scope,cartId)` | `CartPurchaseStateDTO` `{cart_id,state,company_id,holder_module,holder_ref}` lu en base ; `open` renvoie ces trois derniers à null. Le détenteur est interne : ne pas le renvoyer au Store. |
| `assertCartPurchasable(scope,cartId)` | 409 `cart_held`/`cart_transferred` hors `open`. Instantané : l'appeler sous le verrou `cart_id` qui sérialise la mutation. |
| `requirePurchasableCart(scope,companyId,cartId,customerId?)` | requireCart puis assertCartPurchasable, pour les mutations ; les lectures gardent requireCart. |
| `holdCompanyCart(scope,{cart_id,company_id,holder_module,holder_ref,actor})` | Voie obligatoire pour poser un gel. Customer contrôlé comme Buyer actif ; User/system authentifié par l'appelant, metadata cohérente. Company active pour tout acteur. 409 `cart_completed` si une Order existe. Puis `holdCart` du service. L'appelant tient le verrou natif `cart_id`. |
| `guardCompanyCartMutation(scope,{company_id,cart_id,customer_id,line_ids?,checkout_contact?,payment_session?})` | Contrôles du step de garde des wrappers : Buyer actif, état `open`, panier non complété (INVALID_DATA), lignes et session de paiement du panier, contact checkout si demandé. `{cart_id,payment_collection_id}`. Instantané : à exécuter sous le verrou `cart_id`. |
| `assertCartPaymentSession(cart,sessionId,collectionId?)` | Session trouvée dans la collection du panier autorisé, jamais un ID libre ; retourne la collection. |
| `deleteCompanyCartItemsWorkflow`, `updateCompanyCartTaxesWorkflow`, `updateCompanyPaymentSessionWorkflow`, `createCompanyPaymentCollectionWorkflow`, `createCompanyCartPaymentWorkflow` | Wrappers non stockés : verrou `cart_id`, step de garde, natif en `runAsStep`, libération ; décrits ci-dessous. |
| `cartHasOrder(scope,cart)` | `completed_at` ou lien natif `order_cart` ; distingue un rejeu après complétion. |
| `completeCompanyCartWorkflow`, `createCompanyOrderWorkflow`, `createCompanyDraftOrderWorkflow` | Orchestrations persistées détaillées ci-dessous, types d'entrée exportés. |

`@mantajs/core/steps` réexporte les sélections/contrôles de ressources, getCart/companyAddresses/nativeAddress/pagination et `companyOrderIds(scope,companyId?)`. Cette dernière collecte tous les IDs attribués par pages de 1000 ; elle ne tronque pas l'historique mais son coût croît avec le volume. Ne pas l’utiliser pour construire une liste paginée : préférer `selectCompanyOrders` après autorisation. Les listes paginées doivent conserver les prédicats SQL d’attribution ou d’appartenance avant count/pagination ; voir [exploitation](operations.md), qui distingue les limites de la baseline et les corrections postérieures.

`@mantajs/core/modules/b2b-core` expose la définition de module Medusa. Les routes, hooks, links et migrations sont découverts par le chargement du plugin ; ne pas les enregistrer une seconde fois. `@mantajs/core/admin` expose les extensions compilées de l'Admin. Les fichiers `compat/*` sont des adaptations versionnées, sans garantie sur une autre version native. Les sous-chemins internes qui se résolvent via wildcard ne constituent pas automatiquement un contrat stable.

`import "@mantajs/core/types/rbac"` charge l'augmentation TypeScript des ressources B2B pour l'intégrateur qui active le RBAC natif. Elle ne charge pas à elle seule un module Enterprise, une licence, un rôle ou un octroi. Le script de migration des huit policies est décrit dans [installation](installation.md).

## Workflows publics

Checkout :

```ts
import { completeCompanyCartWorkflow } from "@mantajs/core/workflows";
const { result } = await completeCompanyCartWorkflow(container).run({
  input: { company_id: companyId, cart_id: cartId, customer_id: authenticatedCustomerId },
});
```

`authenticatedCustomerId` vient de l'authentification de l'appelant. Le workflow persisté `b2b-complete-company-cart` verrouille `b2b-checkout:<cart_id>`, contrôle l'acteur, refresh le panier non complété, recontrôle, appelle completeCart natif, attache idempotemment l'Order et enregistre le premier acteur de placement. Le relais de l'événement natif order.placed porte l'événement B2B ; le wrapper ne l'émet plus directement. Le créateur reste une provenance. Conserver cette frontière et la compensation native dans toute extension ; une révocation concurrente ne promet pas l'annulation atomique d'un paiement engagé.

Création marchande/système :

```ts
import { createCompanyOrderWorkflow } from "@mantajs/core/workflows";
// container est celui de l'application ; tous les IDs viennent de ses ressources.
// L'adaptateur appelant a déjà autorisé authenticatedUserId.
const { result } = await createCompanyOrderWorkflow(container).run({
  input: {
    company_id: companyId, region_id: regionId, sales_channel_id: salesChannelId,
    email: "reception@example.test", shipping_phone: "+33000000000",
    items: [{ variant_id: variantId, quantity: 2 }],
    actor_id: authenticatedUserId, origin: "admin",
  },
});
```

`b2b-create-company-order` réutilise createOrder natif, attribution, confirmation/réservations natives et événements après attribution. `customer_id?` peut désigner un membre actif ; sinon aucune identité fictive n'est créée. `shipping_address_id?` choisit une adresse Company. `origin` admin/import/system selon l'appel privilégié. Le type permet `email?` pour la préparation, mais la création finale exige un e-mail valide et un téléphone de livraison après résolution. Cette création n'est pas un encaissement.

`createCompanyDraftOrderWorkflow` (`b2b-create-company-draft-order`) persiste un Draft Order natif, éventuellement vide, avec attribution Company ; il accepte les champs [DraftCreate](api.md) et les prix négociés. Contact final et réservations sont contrôlés à la conversion. Les opérations HTTP d'édition restent des adaptateurs du moteur Draft natif.

Mutations de panier sous verrou : chaque wrapper prend `{company_id,cart_id,customer_id}`, avec `customer_id` issu de l'authentification. Il acquiert le verrou `cart_id` brut, exécute `guardCompanyCartMutation` dans un step, appelle le natif par `runAsStep`, puis libère le verrou. Un échec compense le natif, puis libère le verrou.

| Workflow | Natif composé | Entrée en plus | Résultat |
| --- | --- | --- | --- |
| `b2b-delete-company-cart-items` | `deleteLineItems` (puis son refresh) | `ids` | `{cart_id,payment_collection_id}` |
| `b2b-update-company-cart-taxes` | `updateTaxLines` forcé | — | `{cart_id,payment_collection_id}` |
| `b2b-update-company-payment-session` | `updatePaymentSessionClientData`, qui ne prend aucun verrou natif | `payment_session_id`, `payment_collection_id?`, `client_data` | session native |
| `b2b-create-company-payment-collection` | `createPaymentCollectionForCart`, seulement sans collection | — | ID de la collection, existante ou créée |
| `b2b-create-company-cart-payment` | `refreshCartItems`, `createPaymentCollectionForCart` si absente, `createPaymentSessions` ; TTL 120 s | `provider_id`, `data?` | session native |

Un workflow parent qui compose un wrapper tient lui-même `cart_id` (`acquireLockStep` avec `executeOnSubWorkflow:true`) : composé, le wrapper saute son acquisition. Ces wrappers et les natifs de paiement ou de complétion sans garde sont refusés par la voie HTTP générique des workflows ([sécurité](security.md#gel-dachat-et-ordre-des-verrous)).

L'ouverture Store utilise `registerCompanyWorkflow` depuis `@mantajs/core/workflows/company-registration` et le service `registerCompanyForCustomer`. Ce workflow n'est pas réexporté par l'index `/workflows`. Son appelant privilégié doit conserver authentification, validation stricte, slug généré et rattachement du seul Customer courant ; utiliser [la route Store](api.md) pour le parcours public normal.

## Reprise explicite d'une transaction interrompue

Les workflows publics persistés exposent aussi `retryStep` via l'objet workflow natif. Exemple backend privilégié pour le checkout, après inspection d'une exécution interrompue :

```ts
import { Modules, TransactionHandlerType } from "@medusajs/framework/utils";

// Script backend autorisé. workflowId/transactionId proviennent de l'exécution
// inspectée ; stepId est l'ID observé et choisi après rapprochement des effets.
const engine = container.resolve(Modules.WORKFLOW_ENGINE);
const [execution] = await engine.listWorkflowExecutions({
  workflow_id: workflowId,
  transaction_id: transactionId,
});
if (!execution) throw new Error("Workflow execution not found");
const step = execution.execution?.steps?.[stepId];
if (!step || step.invoke.status !== "waiting_response")
  throw new Error("Inspect this execution before retrying its invoke handler");
await engine.retryStep({
  idempotencyKey: {
    workflowId: execution.workflow_id,
    transactionId: execution.transaction_id,
    stepId: step.id,
    action: TransactionHandlerType.INVOKE,
  },
});
```

Repérer l'exécution dans **Admin → Settings → Workflows**, puis lire ses détails via `GET /admin/workflows-executions/{workflow_id}/{transaction_id}` avec une session Admin autorisée. Vérifier les données d'entrée du panier/Company, pas seulement le dernier workflow de la liste. Les clés de `workflow_execution.execution.steps` et leur champ `id` donnent les IDs exacts ; `invoke.state/status` distingue un appel interrompu d'un step terminé. La forme structurée ci-dessus laisse le SDK construire sa clé, sans concaténation manuelle. Une compensation (`compensate`) n'est pas un nouvel appel `invoke` et demande son inspection propre. Suspendre les nouvelles écritures sur la ressource pendant ce rapprochement/retry.

Le natif `complete-cart` (Store B2C ou sous-workflow de `b2b-complete-company-cart`) ne se poursuit plus par `POST /admin/workflows-executions/.../run|steps/success|steps/failure`. Cette voie reprendrait après son hook `validate`, donc sans relire un gel ou un transfert posé entre-temps. Pour un panier dont seule la réponse manque, relancer la route de complétion dédiée : la nouvelle exécution reprend les verrous, rejoue les contrôles et renvoie l'Order déjà créée. Pour un step réellement interrompu, utiliser `retryStep` côté serveur comme ci-dessus. Relire d'abord `getCartPurchaseState` en tenant le verrou `cart_id`, et ne pas relancer si l'état n'est plus `open`.

Utiliser le workflow correspondant pour une création marchande ou un Draft. Conserver la transaction et les données initiales ; ne pas créer une nouvelle transaction pour simuler sa reprise. Un `.run` avec le même `transactionId` ne suffit pas à relancer un step resté `invoking`/`waiting_response` après mort du processus. `retryStep` programme la reprise native : observer son traitement et les effets persistés avant d'annoncer le succès. Ne pas confondre cette opération avec le rejeu HTTP d'un checkout dont seule la réponse a été perdue.

Références natives : [inspection des exécutions](https://docs.medusajs.com/learn/fundamentals/workflows/store-executions#retrieve-workflow-executions), [retry manuel](https://docs.medusajs.com/learn/fundamentals/workflows/retry-failed-steps#manually-retry-a-step).

Les steps internes ne deviennent pas des API applicatives et leur clé ne doit pas être fabriquée depuis leur nom supposé. L'outil opérateur relève la clé exacte de l'exécution conservée par le provider. Authentification, autorisation, inspection des verrous, déduplication des effets et traitement des compensations restent nécessaires ; [exploitation](operations.md) précise la procédure et ses limites. La persistance n'est pas une promesse de reprise automatique ou d'effet exactement une fois.

## Service métier

Résoudre `container.resolve("b2b_core")`. Les CRUD Medusa générés existent pour les neuf modèles (`createCompanies`, `listCompanies`, `listAndCountCompanies`, `updateCompanies`, `softDeleteCompanies`, etc.) ; ils ne sont pas des routes Store et ne valident pas tous les contrats de l'orchestration.

| Méthode | Garantie métier |
| --- | --- |
| `createCompanyWithBilling(data,context?)` | Company et facturation éventuelle en transaction ; `b2b.company.created`. |
| `updateCompany(companyId,data,context?)` | Mise à jour sous verrou Company ; `b2b.company.status_changed` uniquement si le statut change réellement. |
| `registerCompanyForCustomer(data)` | Company/facturation et appartenance du Customer fourni dans **une seule** transaction ; événements (CRUD et métier, acteur Customer) seulement après ce commit ; l'identité doit être validée en amont. |
| `saveBillingAddress(companyId,data,context?)` | Upsert de facturation singleton sous verrou Company. |
| `saveCompanyStoreAddress(companyId,data,addressId?,context?)` | Création/édition avec propriétaire vérifié, facturation et défaut de livraison uniques. |
| `saveCompanyAddress(companyId,data,addressId?,context?)` | Écriture back-office d'une adresse de la Company (propriétaire vérifié, sans remplacement du défaut de livraison). |
| `removeCompanyStoreAddress(companyId,addressId,context?)` | Livraison du compte, sans suppression de la facturation. |
| `grantBuyer(companyId,customerId,context?)` / `revokeBuyer(...,context?)` | Couple verrouillé ; activation/révocation idempotentes, événement uniquement sur transition. grantBuyer ne prouve pas à lui seul l'existence du Customer natif et **n'exécute aucun validateur** : appel backend privilégié. Le point d'entrée validé est `grantCompanyBuyerWorkflow` (ci-dessous). |
| `getCompanyGroupIds(companyId)` | IDs triés des groupes courants non supprimés, sans plafond de première page. |
| `addCompaniesToGroup(groupId,companyIds,context?)` | Vérifie tous les IDs avant ajout, déduplique, ajout idempotent. |
| `removeCompaniesFromGroup(groupId,companyIds,context?)` | Retrait logique idempotent. |
| `attachCartContext(data)` | `{context,created}` ; unique par cart_id, Company et créateur/origine. |
| `attachOrderContext(data)` | `{context,created}` ; unique par order_id, snapshot/version, initiateur/origine et acteur optionnels. |
| `holdCart({cart_id,company_id,holder_module,holder_ref})` | Primitive de confiance : `HoldCartResult` `{hold,created}` sous verrou `b2b-cart:{cart_id}`. Elle vérifie la propriété CartContext et l'existence de la Company, pas son statut actif ni l'acteur ; passer par `holdCompanyCart`. Rejeu idempotent du même détenteur ; reprise d'un gel `released`. |
| `commitHold({cart_id,holder_module,holder_ref})` | `CartHoldDTO` ; `pending` → `committed`, terminal et idempotent. |
| `releaseHold({cart_id,holder_module,holder_ref})` | `CartHoldDTO` ; `pending` → `released`, idempotent ; refusé après commit (`cart_transferred`). |
| `getPurchaseState(cartId)` | `CartPurchaseStateDTO`, sans écriture. |

L'indicateur `created` permet de compenser uniquement le contexte nouvellement créé. Les méthodes d'attachement refusent une autre Company et préservent le snapshot/acteur existant. Un appel direct CRUD qui contourne ces méthodes doit reprendre explicitement les invariants et **n'émet aucun événement métier** `b2b.*` (seulement les événements CRUD `b2b_core.*`) ; ce n'est pas une recette d'intégration conseillée. La provenance (`{actor?,origin?}`, type `B2BAudit`) voyage **dans le paramètre `@MedusaContext` historique** (type `Context & B2BAudit`) : les positions des arguments sont inchangées et un intégrateur qui passait déjà un `Context` (`transactionManager`, `manager`, `messageAggregator`…) peut y ajouter `actor`/`origin`. C'est une déclaration de l'appelant backend, privilégiée : le service ne l'authentifie pas ; une valeur mal formée est ignorée. Omis, l'acteur publié est `{type:"system",id:null,unknown:true}`, origine `system`. Les routes Admin et Store de Core transmettent l'acteur authentifié (`auth_context`).

L'indicateur `created` permet de compenser uniquement le contexte nouvellement créé. Pour un gel, la compensation d'un `created:true` est `releaseHold` du même détenteur, jamais une suppression CRUD. Un détenteur étranger reçoit 409 sur un gel vivant et 404 sur un gel absent ou libéré. Les types `CartHoldDTO`, `HoldCartInput`, `CartHoldTransitionInput`, `HoldCartResult`, `CartPurchaseStateDTO`, `CartHoldState`, `CartPurchaseState`, `CartHoldHolder` et les codes `CART_HELD`, `CART_TRANSFERRED`, `CART_HOLD_RELEASED` sont exportés depuis `@mantajs/core/workflows`. Le module Core ne connaît aucun module détenteur ; l'intégration réelle d'un détenteur (workflow, verrous, compensation) reste à qualifier. Les méthodes d'attachement refusent une autre Company et préservent le snapshot/acteur existant. Un appel direct CRUD qui contourne ces méthodes doit reprendre explicitement les invariants ; ce n'est pas une recette d'intégration conseillée.

## Sélection restreinte par une extension

```ts
import { requireCompany, selectCompanyOrders } from "@mantajs/core/workflows";
await requireCompany(req.scope, req.params.company_id, req.auth_context.actor_id);
const page = await selectCompanyOrders(req.scope, req.params.company_id, {
  ...req.query,
  customer_id: req.auth_context.actor_id,
});
res.json(page);
```

L'exemple ajoute une sélection par Customer natif de l'Order ; il ne signifie pas « acteur de placement ». Une règle par acteur doit sélectionner `OrderContext.placed_by_actor_id`. Appliquer la même règle au détail, mutations, export, paiement et finalisation ; interdire les anciennes routes plus larges. Un filtre client ou un filtre après pagination fausse droits et count. La simple présence de cet exemple n'active pas des Orders personnelles dans la baseline partagée.

Département/holding/budget doivent avoir un module et des links appropriés ; metadata convient à un complément simple sans cycle de vie propre. Ne pas changer Company/attribution pour masquer une restriction de visibilité. Une Order appartenant simultanément à plusieurs Companies change un invariant central et demande un autre contrat de stockage/reprise.

## Hooks et événements

Core possède ses gestionnaires de contexte sur create/add/update/refresh Cart, création Order, prix de livraison, promotions Cart/preview et calculs d'édition/retour/échange/claim raccordés. Medusa n'accepte pas simplement un second gestionnaire sur le même hook : réutiliser les fonctions de contexte et composer un parcours adapté, sans doubler l'enregistrement.

La création Cart calcule des promotions avant l'attachement durable : le contexte initial vient de métadonnées serveur déjà validées. Les garde-fous refusent les marqueurs B2B fournis par le client. Les adaptateurs internes (hook orderCreated de completeCart, promotions de création Order) et patchs sont des surfaces à requalifier à chaque version.

Le subscriber de l'événement natif `order.placed` relaie `b2b.order.placed` pour une commande attribuée, avec `event_id` stable pour l'Order. Les wrappers n'émettent plus directement cet événement. Un consommateur exigeant l'attribution écoute ce relais, sans supposer qu'un autre subscriber natif dispose déjà de toutes les relations. L'événement porte l'ID Order, Company, initiateur, acteur et origine suivant le contexte enregistré. Dédupliquer les effets sur event_id : livraison au moins une fois selon le provider, pas exactement une fois ; un bus local non durable n'assure pas la reprise après crash. Les événements du module (`b2b_core.b2b-company.*`, adresses/buyers) alimentent notamment Search. Les subscribers ne constituent jamais un contrôle synchrone d'accès. Ne pas envoyer de notification réelle depuis une fixture de documentation.

## Contrat d'extension `@mantajs/core/extensions`

Objectif : ajouter une règle locale qui **refuse** un achat ou une inscription, enrichir les attributs commerciaux de prix et de promotion, et écouter des événements métier — sans modifier Core et sans occuper un hook natif déjà pris. Le contrat est volontairement petit ; il n'est pas un framework.

### Enregistrement

Un registre `B2BExtensionRegistry` par instance du module `b2b_core` (`container.resolve("b2b_core").extensions`), jamais global. Deux voies :

```ts
// medusa-config.ts — les options du plugin sont transmises à son module b2b_core
import { creditLimit } from "./src/b2b/credit-limit";
plugins: [{ resolve: "@mantajs/core", options: { extensions: [creditLimit] } }];

// ou, depuis du code qui détient le container (test, loader de module applicatif)
import { registerB2BExtension } from "@mantajs/core/extensions";
registerB2BExtension(container, creditLimit);
```

Fermeture en cas d'échec : seule l'absence déclarée du module (`hasRegistration("b2b_core") === false`) signifie « aucune extension ». Une erreur de résolution d'un module enregistré (construction échouée, extension invalide, dépendance cassée) est propagée et l'achat/inscription/activation est refusé, jamais autorisé sans politique.

`id` unique (doublon refusé : `already registered`). Ordre d'exécution déterministe : `order` croissant (défaut 0) puis `id`, indépendamment de l'ordre d'enregistrement.

```ts
import type { B2BExtension } from "@mantajs/core/extensions";
export const creditLimit: B2BExtension = {
  id: "acme.credit-limit",
  order: 10,
  commercial_keys: ["acme_tier"],
  async validatePurchase(input, { container }) {
    if (input.commerce_type === "b2b" && (input.total ?? 0) > 50_000)
      throw new Error("Credit limit exceeded");
  },
  async commercialContext(input) {
    return input.company_id ? { acme_tier: "gold" } : undefined;
  },
};
```

Sans contribution, retourner `undefined` (cela évite aussi l’inférence TypeScript de propriétés optionnelles à `undefined` dans une union avec `{}`).

### Garanties

| Point | Contrat |
| --- | --- |
| Entrées | Copies profondes gelées (`schema_version: 1`) : une mutation n'atteint ni Core ni l'extension suivante. |
| `validatePurchase(input,ctx)` | Peut seulement **refuser** (lever). Valeur de retour ignorée. Une `MedusaError` est propagée telle quelle ; toute autre erreur devient `NOT_ALLOWED` `Refused by extension "<id>": <message>`. Séquentiel, s'arrête au premier refus. |
| Opérations | `cart.complete` (B2B : étape `b2b-validate-company-checkout` **sous le verrou**, après la revérification de l'acteur courant, avant la finalisation native ; B2C : hook natif `completeCart.validate` ; le hook natif revalide aussi le B2B avec son acteur courant, les validateurs restent read-only et idempotents), `order.create` et `draft.create` (après préparation Core : statut, devise, ACL, adresses ; avant toute écriture). |
| `validateRegistration(input,ctx)` | Même règle, avant l'écriture Company/Buyer de l'inscription Store. |
| `validateBuyerGrant(input,ctx)` | Même règle, avant l'activation d'un Buyer par `grantCompanyBuyerWorkflow` (route Admin buyers). Company et Customer déjà vérifiés existants. |
| `commercialContext(input,ctx)` | Attributs scalaires (string, number **fini** — `NaN`/`Infinity` refusés —, boolean, null, tableaux de scalaires) **déclarés** dans `commercial_keys`. Clé non déclarée ou réservée Core (y compris `constructor`/`prototype`) : erreur. Deux extensions ne peuvent pas déclarer la même clé (refus à l'enregistrement). Appelé une fois par calcul, dans les chemins prix **et** promotion (Cart, Order/édition, Draft), avec la même entrée. |
| Clés réservées | `B2B_RESERVED_CONTEXT_KEYS` (`commerce_type`, `company_id`, `company_group_ids`, `customer`, `customer_id`, `region_id`, `currency_code`, `sales_channel_id`, …) : non déclarables ; les valeurs Core sont de toute façon appliquées en dernier. |
| B2C | `commerce_type: "b2c"`, `company_id: null`, `company_group_ids: []` : un Customer personnel ne reçoit jamais d'avantage Company, même s'il est aussi Buyer. |
| Paiement | Le seam `b2b_company_payment_options.assertCartAllowed` est conservé, indépendant du registre. |

`input.actor`/`input.origin` décrivent l'appelant tel que Core le connaît. Les points d'entrée backend (`createCompanyOrderWorkflow`, `createCompanyDraftOrderWorkflow`, service) sont **privilégiés** : un `actor_id` reçu en JSON n'est pas authentifié par Core ; dans ce cas l'acteur peut être `unknown: true`.

### Hooks de workflow

Pour une logique propre à une application (un seul gestionnaire par hook Medusa, donc réservés à l'intégrateur final) : `completeCompanyCartWorkflow.hooks.validateCompanyCheckout`, `createCompanyOrderWorkflow.hooks.validateCompanyOrder`, `createCompanyDraftOrderWorkflow.hooks.validateCompanyDraft`, `registerCompanyWorkflow.hooks.validateCompanyRegistration`, `grantCompanyBuyerWorkflow.hooks.validateCompanyBuyerGrant`. Chacun s'exécute après les validateurs du registre et reçoit **uniquement** un snapshot gelé construit pour lui : `{purchase}`, `{registration}` ou `{grant}` (`purchase` vaut `null` pour un panier déjà finalisé rejoué). L'entrée du workflow et les données préparées (cart_id, company_id, customer_id, lignes) ne sont jamais exposées : modifier le payload ne peut pas rediriger l'opération. Un gestionnaire refuse en levant une erreur. Les extensions réutilisables doivent passer par le registre, composable.

### Activation d'un Buyer

`grantCompanyBuyerWorkflow` (`@mantajs/core/workflows`, ID `b2b-grant-company-buyer`) est le point d'entrée utilisé par `POST /admin/b2b/companies/:id/buyers`. Ordre : chargement de la Company existante (quel que soit son statut : un marchand administre une Company suspendue) et du Customer natif existant — un ID inconnu est refusé avant tout callback ; puis `validateBuyerGrant` des extensions (snapshot `B2BBuyerGrantInput` : Company, Customer/email, acteur, origine, `already_active`) ; puis le hook `validateCompanyBuyerGrant` ; enfin `grantBuyer` (verrouillé, idempotent, `b2b.buyer.granted` sur transition seulement). La route dérive `actor_id` de la session Admin, jamais du JSON (corps strict `{customer_id}`) ; l'API générique `/admin/workflows/b2b-grant-company-buyer/run` est refusée. Hors périmètre : la première appartenance de l'inscription Store est contrôlée par `validateRegistration` (pas par ce workflow) ; les appels backend directs à `grantBuyer`, `createBuyers`/`updateBuyers` restent privilégiés et ne déclenchent aucun validateur.

### Événements métier versionnés

Constantes `B2BEvents` et types `B2BEventPayloads`. Enveloppe commune : `event_id` (UUID par mutation, identique à chaque relivraison du message), `schema_version: 1`, `occurred_at`, `company_id`, `resource {type,id}`, `actor`, `origin`, `action`.

| Événement | Spécifique |
| --- | --- |
| `b2b.company.created` | `to.status` |
| `b2b.company.status_changed` | `from.status`, `to.status` |
| `b2b.buyer.granted` / `b2b.buyer.revoked` | `customer_id`, `from.active` (`null` si nouveau), `to.active` |
| `b2b.company_group.company_added` / `company_removed` | `company_group_id` |
| `b2b.company_address.created` / `updated` / `deleted` | `kind` |
| `b2b.draft_order.created` | `order_id`, `customer_id` ; `event_id = b2b.draft_order.created:<order_id>` |
| `b2b.order.placed` | Inchangé (`B2BOrderPlacedPayload`, `event_id = b2b.order.placed:<order_id>`). |

Un rejeu sans changement (grant d'un Buyer actif, statut identique, ajout d'une Company déjà membre) n'émet aucun événement métier. Les événements CRUD `b2b_core.*` restent émis. Livraison **après commit** de la transaction ouverte par la méthode métier elle-même (y compris l'inscription : Company + Buyer en une transaction) ; un rollback de cette transaction n'émet rien. Limite : si l'appelant fournit son propre `transactionManager` dans le contexte, le décorateur natif `@EmitEvents` livre les événements au retour de la méthode, donc **avant** le commit de l'appelant, et un rollback ultérieur de l'appelant ne les retire pas ; traiter alors l'événement comme un signal et relire l'état. Pas d'outbox ni d'exactement-une-fois : un crash entre le commit DB et la réception par le bus peut perdre un événement, même si ce bus est durable ; la durabilité protège les messages déjà enfilés, et un provider peut relivrer. Les subscribers doivent être idempotents sur `event_id` et ne pas appeler de SaaS dans une transaction Core. Les écritures CRUD directes (`updateCompanies`, `createBuyers`…) restent privilégiées et n'émettent pas d'événement métier.

Exemple complet (refus, attribut commercial, subscriber idempotent, deux extensions) : `examples/b2b-extensions` du dépôt source (non livré dans l'archive).


## Optional native Company draft operation policies

`@mantajs/core/lib/draft-operation-policy` exports `registerDraftOperationPolicy(container,{id,run})` and the input/policy types. Registration is application-container scoped; Core imports no consumer module. Unique stable IDs determine policy order. A policy receives `{order_id,method,path,actor_id}` and `{container}` and must await its `next()` continuation, at most once. Reject with MedusaError to prevent the native operation. Register at application startup from a plugin loader. No registration preserves Core-only behavior.

Policies wrap native Company draft writes and recheck their Company binding inside the protected continuation. Proposition Management uses this extension to hold its draft adoption lease across native edits and refuse conversion/deletion of a bound draft. Middleware checks alone cannot prevent a request already in flight from writing after adoption. This candidate contract requires compatible Core and consumer archives tested together; it does not attest historical0.2.0 archives contain the export.

## Generic Cart → native draft workflow

```ts
import { prepareCompanyCartDraftWorkflow } from "@mantajs/core/workflows"
const { result } = await prepareCompanyCartDraftWorkflow(container).run({
  input: { company_id, cart_id, actor_id: merchantUserId,
    mode: "copy", idempotency_key: operationKey },
})
// An intact ready replay returns this draft ID. Partial native creation refuses with needs_recovery.
```

`prepareCompanyCartDraft(scope,input)` exposes the same privileged operation as an async function. `cartDraftIdentity(input)` derives its scoped operation and reserved draft IDs; it is not an authorization grant. Never accept actor_id from an untrusted HTTP payload. The caller authenticates/authorizes the merchant or service; Core rechecks active Company, authoritative CartContext and purchase/payment state under locks. A Transfer hold is terminal after commit. The journal and native workflow are not an atomic database/storage transaction. If a native Order already exists with a non-`ready` journal, the operation returns HTTP409 with persisted preparation state `needs_recovery`; replaying the same key does not finalize it automatically. A `ready` replay requires a server completion receipt v1, intact Company attribution and placement, and a consistent terminal transfer hold when applicable. The receipt is written atomically with `ready` after the native workflow, initial promotion handling and transfer commit. Later legitimate promotion edits/removal do not invalidate a completed preparation. A historical `ready` without that receipt refuses with HTTP409 and persisted preparation state `needs_recovery`; no automatic migration or repair is performed. Reconcile an interrupted operation through an authorized operational procedure; do not delete/release it blindly. There is no automatic repair or journal sweeper. This capability requires no negotiation module.

The native completion validate hook now applies registered `validatePurchase` policies to B2B carts as well as personal carts, covering direct native workflow completion. The Company wrapper's validation/hook contract remains intact; a composed wrapper may revalidate inside native completion. Validators are side-effect-free preconditions, not notification or external payment triggers. Completed-cart replay does not revalidate a historical order against new rules.


### Current checkout actor and native completion

`CartContext.customer_id` and `OrderContext.customer_id` keep the historical creator. They do not identify the customer completing a shared cart. The authenticated Company wrapper persists its checked Company/Cart/current Customer envelope as the native child step input. On every child invocation, including a retry restored from persisted parent data, Core checks the current Customer is still an active Buyer under the checkout/cart locks, then scopes that actor to the native call with private async-local storage. Only `{ id: cart_id }` reaches the native workflow input. Async-local state itself does not survive a process restart. A server-generated UUID stored by the parent identifies the lock owner; distinct parent executions never share it. Before each native child invocation Core reacquires/refreshes `b2b-checkout:<cart_id>` then `cart_id` with that owner, before checking the Buyer. Lock contention refuses completion; it cannot fall back to an unlocked validation. The parent release and compensation use the same owner.

The native validation hook rechecks the Buyer and runs purchase policies with this current actor, even if the cart projection has not changed. The server callback also runs current purchase policies before invoking the child: a child hook already checkpointed by the SDK may not execute again. A fresh wrapper checkout can therefore validate three times (parent, callback, native hook); no equality of cart snapshots suppresses those policies. A policy can change independently of the cart. Validators must therefore be read-only and idempotent. The public `validateCompanyCheckout` hook still receives its independent frozen snapshot; changing that payload cannot change the persisted actor envelope. The native order attribution records this actor in `placed_by_actor_*` while retaining the historical customer separately.

Direct native completion without the private server context uses the authoritative Company binding, `customer_id: null`, and `actor: { type: "system", id: null, unknown: true }`. Cart/customer metadata, `additional_data`, and HTTP fields cannot prove a current checkout actor. Policies requiring a known Buyer must refuse this unknown actor or require the Company wrapper. An already ordered cart returns its existing order without rerunning commercial policies. A later wrapper replay preserves an existing unknown placement rather than retrospectively claiming that customer placed the order.

For privileged `prepareCompanyCartDraft` / `prepareCompanyCartDraftWorkflow`, optional `customer_id` selects an active native Customer/Buyer of the source Company; a Buyer from another Company is refused. The authenticated Admin cart-to-draft endpoint accepts the same optional field. This selection is part of the idempotency request: changing it requires a new key. With no explicit choice, the creator is retained only while still an active Buyer; otherwise the private draft uses the cart contact email with no Customer. This does not silently assign the merchant or another Buyer, change cart history, publish a proposal, or send email. Review the contact before publishing a Sales Proposal. Existing native UI keeps its current selection flow; this field is available to privileged integrations without adding a new UI picker.


The parent captures a private normalized JSON fingerprint of Core's `getCart` projection **after** the placement write. On each invocation the callback compares the current projection under both leases before entering an unfinished native child. A changed projection fails closed with `checkout_cart_changed`; it must not silently resume a native query checkpoint from an older cart. Dates and JSON-serializable number DTOs normalize through JSON, and object key order does not matter. Timestamps, nested projected fields, contact, payment state and metadata are retained. Even a legitimate payment/source change can require recovery: reconcile an interrupted native payment/order before beginning a new checkout attempt. Core does not automatically replace the persisted fingerprint or issue a new attempt on the same execution. Existing orders remain replayable and skip this commercial revalidation.

This guard covers the values read by Core's `getCart` projection, not every unprojected native relation or an arbitrary provider's external state. The SDK/module tests exercise envelope reconstruction, current policy/Buyer refusal, lease reacquisition and cart drift; they do not prove PostgreSQL/Redis restart recovery or process-kill compensation. Those require integrated qualification with the installed composition. In-flight transactions created before the private envelope/owner/fingerprint contract require explicit reconciliation; no historical Customer or metadata is promoted into a replacement proof.
