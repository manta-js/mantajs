---
title: "Modes de commerce"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/dashboard/commerce-modes/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/dashboard/commerce-modes.md"
---

# Modes de commerce

Source: https://mantajs.com/fr/docs/dashboard/commerce-modes/

Choisissez le menu marchand de votre boutique : achats entreprise uniquement, ou achats personnels et entreprise. Réglez le mode dans Settings → Commerce, puis vérifiez la navigation décrite ci-dessous. Ce réglage organise l’Admin ; le backend contrôle toujours les droits de chaque utilisateur.

<a id="the-setting"></a>
## Le réglage

Dans **Settings → Commerce**, choisissez **B2C and B2B** (`mixed`) ou **B2B only** (`b2b_only`). Core conserve ce réglage via `/admin/b2b/settings/commerce` ; il modifie la navigation, pas les droits.

Une nouvelle installation utilise **B2C and B2B** (`mixed`) par défaut.

| Mode | Menu |
| --- | --- |
| `mixed` | Catalogue partagé, puis sections B2C et B2B. **Orders** B2B contient **Draft Orders** ; **Companies** regroupe **Buyers** et **Company groups** ; **Promotions** contient **Campaigns**, à côté de **Price Lists**, lorsque Core fournit ces pages. |
| `b2b_only` | Le catalogue partagé, puis les entrées B2B. Les pages B2C de commandes, brouillons de commande, clients, listes de prix et promotions redirigent vers leur page B2B ; les groupes clients redirigent vers les groupes d’entreprises. |

> Un mode de commerce est un réglage de la boutique, pas une permission. Un lien visible n’accorde rien ; un lien masqué ne retire rien.

<a id="when-the-setting-can-t-be-read"></a>
## Lorsque le réglage ne peut pas être lu

| Situation | Ce que montre Dashboard |
| --- | --- |
| Core n’est pas installé | Le menu Medusa habituel. |
| L’utilisateur ne peut pas lire le réglage | Le menu mixte. Le serveur décide toujours de ce qu’il peut faire. |

<a id="where-b2b-pages-come-from"></a>
## D’où viennent les pages B2B

Core fournit les pages de gestion des entreprises et des achats B2B. Les autres plugins installés peuvent ajouter leurs propres pages. Dashboard les place dans la section correspondante du menu.

Core fournit les mêmes routes métier dans les deux Admins. L’Admin natif expose ses entrées Core ; Dashboard les regroupe et conserve les fils d’Ariane métier liés à la ressource courante. Changer la navigation n’accorde aucun droit.

[Ajouter une page à la section B2B](customization.md#add-a-page-to-the-b2b-section)

<a id="search"></a>
## Recherche

Dans la section B2B, la recherche globale utilise `/admin/b2b/search`. Dans la section B2C, elle utilise la recherche Medusa habituelle.

Recherchez les entreprises depuis la liste **Companies**. Core fournit son index privé, initialisé par la migration et le démarrage natifs avec la configuration Search par défaut. La recherche globale B2B filtre les données natives ; elle n’ajoute pas d’entité entreprise. Voir la [référence de recherche du package](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/segmentation.md).
