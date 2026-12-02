# Historical record

This page preserves an earlier edition and its original evidence. It does not qualify Core 1.0.0 or Dashboard 0.3.0. Follow [current compatibility](compatibility.md) and [current release](release.md) for the distribution candidate.

# Bilan public de la baseline technique

[Référence](index.md) · [Compatibilité](compatibility.md) · [Distribution](release.md)

## Référence et date

La qualification technique locale du **9 novembre 2026** porte sur Core **0.2.0**, source `a346bfdd0ddd0395859c71e5708b372c3c52417d`, avec Medusa **2.22.5**, UI **4.2.12**, Node **24.14.1**, npm **11.7.0** et PostgreSQL **16**. Les tables natives et Core sont colocalisées dans PostgreSQL et les trois patchs natifs documentés sont appliqués.

Ce bilan expurgé résume les rapports de fiabilisation et leur consommateur indépendant. Il ne revendique pas un résultat pour une archive reconstruite après cette baseline, ni un nouveau lot documentaire. Une livraison doit identifier sa propre archive exacte et ses contrôles ; voir [distribution](release.md).

## Surfaces effectivement vérifiées

| Surface | Preuve acquise dans la baseline |
| --- | --- |
| Installation indépendante | Installation npm puis lockfile, patchs explicites, migrations neuves, build backend et imports publics depuis l'archive, sans dépendance au checkout source. Le consommateur indépendant reçoit le paquet et sa documentation. |
| Cinq compositions | `company-shop`, `reseller-portal`, `retail-reseller`, `professional-supplier`, `complete-commerce` : backend, migrations neuves, HTTP autorisé/refusé et achats Store desktop 1440/mobile 390 jusqu'à Order persistée. Achat personnel joué lorsque proposé par le profil. |
| Admin visible | Deux parcours complets sur Company-shop et Professional-supplier ; espaces Company/B2B, actions natives et Draft natif restauré. Le dashboard natif a sa recette distincte de reproduction/rejeu et ne dépend pas du seul build Admin. |
| Isolation et commerce | Personnel/A/B, collègues, révocation du créateur, groupes/audiences/prix, taxes/promotions, concurrence/rejeu ; paiement manuel, livraison/retour, remboursement, édition/annulation, échange/claim selon les recettes exécutées. Les tarifs professionnels des fixtures ne sont pas les tarifs publics de Company-shop. |
| Contact marchand | Order et Draft sans `customer_id` : aucun Customer ajouté, identité native nulle, contact explicite et snapshot conservés. Tiers/révoqué/autre Company refusés ; séparation des listes personnelles et B2B. Le consommateur froid ne prouve pas à lui seul la conversion Draft ni le checkout Store complet. |
| Upgrade | Passage réel Medusa 2.22.2 → 2.22.5, conservation des données/contacts, secrets inchangés, ancien token utilisable, rejeu sans doublon et second passage de migrations idempotent. Sauvegarde/restauration PostgreSQL jouée dans Company-shop. |
| Redis | Event bus, verrou et workflow Redis natifs ; échec du subscriber, SIGKILL et rechargement AOF, payload/event_id stables, une Order/un contexte et acteur initial conservés. L'interruption intervient **après commit checkout**. |
| Qualité et archive | Types/builds des six packages, lint, tests, exports/types publics, dix sections documentaires et liens dans l'archive ; contrôles locaux de dépendances, secrets et code sur la baseline. Ils sont datés et ne garantissent pas les versions futures. |
| Volume ciblé | Sélections Orders et compteurs aux volumes 100, 10 000 et 100 000, export paginé/backpressure/cleanup/reprise. Mesures à cache chaud et protocole borné ; aucune promesse de SLA ou de débit général. Voir les limites d'usage dans [exploitation](operations.md). |

## Ce que ce bilan ne qualifie pas

- PSP ou banque réels, mandats, webhooks financiers et interruption d'un PSP ; paiement manuel/simulé seulement.
- Toutes les étapes de reprise avant commit : le scénario Redis cité concerne le subscriber après commit.
- Enterprise/RBAC avec licence, Medusa Cloud/Search Cloud, modules répartis entre plusieurs bases ou déploiement multi-instance arbitraire.
- Interfaces dédiées Weight Shipping/Consignment : builds/types/unités présents, mais les cinq starters ne qualifient pas leurs parcours dédiés.
- Holding/filiales, héritage de droits, budgets ou approbations.
- Gel d'achat CartHold et wrappers de panier sous verrou (tranche T1 amendée, postérieure à la baseline) : `tests/cart-hold.test.ts`, `tests/native-boundaries.test.ts` et `tests/integration/cart-hold.ts` sont écrits ou complétés mais **non exécutés**. Aucun typecheck ni build n'est attesté. Restent aussi à prouver : la migration réelle et le snapshot ORM, qui n'est pas généré ; la course PostgreSQL ; le saut du verrou natif par `runAsStep` et sa libération après échec ; la compensation complète du paiement ; la composition avec un détenteur.
- Reproductibilité bit à bit des builds Admin, protection distante de branche ou déploiement en production.

Les mesures de volume concernent les chemins nommés et ne prouvent pas que tout helper ou endpoint est borné. La baseline collectait encore tous les IDs d'attribution pour la liste Admin Draft, et les IDs des Companies d'un groupe avant pagination. Les corrections ultérieures de ces deux sélections utilisent des prédicats SQL ; elles demandent leurs propres résultats et ne sont pas qualifiées par les mesures de cette baseline.

La reprise publique après mort du processus doit distinguer `.run` sur un `transactionId` existant et `retryStep` sur la clé exacte du step interrompu. La baseline Redis ci-dessus ne prouve pas cette reprise avant commit, ni les compensations à tous les points du workflow. Les corrections et épreuves postérieures doivent avoir leur reçu propre avant toute affirmation sur l'archive finale ; voir [procédure opérateur](operations.md).

 Une nouvelle configuration, une extension, un provider ou une version native demande ses contrôles et les refus pertinents. La licence, le scope/compte npm, le dépôt public et le canal de support restent à définir avant diffusion officielle ; aucune publication n'est attestée ici.
