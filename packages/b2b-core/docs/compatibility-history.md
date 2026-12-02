# Historical record

This page preserves an earlier edition and its original evidence. It does not qualify Core 1.0.0 or Dashboard 0.3.0. Follow [current compatibility](compatibility.md) and [current release](release.md) for the distribution candidate.

# Current local host target — Medusa 2.23.1

Use the supplied local tar archive and its checksum, exact Medusa **2.23.1** peers, UI **4.3.1**, **Node 24.14.1** and **npm 11.21.3**. No npm registry publication is claimed. `engines.node` is a minimum declaration, not a qualification of every admitted Node release.

An independent synthetic `reseller-portal` Alpha consumer has an independent local-archive installation receipt and a targeted HTTP/security recipe with 80 HTTP checks passed (2026-12-01, `reseller-portal` Alpha); these are 128 assertions within that receipt, not 128 HTTP checks. This is experimental compatibility for the tested Alpha bytes and scenarios only. It does not qualify the later Beta bytes, all APIs, native original Admin UI, other suite plugins, every composition or PALAS functional parity. Beta needs its own archive checksums, installation, security and UI acceptance. See [installation](installation.md) for the active two Core patches and [release](release.md) for distribution limits.

The host upgrade does not change the community Core/Admin snapshot provenance: **Medusa 2.22.5**, with the separately regenerated native 2.23.1 Draft adapter documented by its own provenance. Preserve the existing LICENSE/NOTICE/provenance and exclusions; installing a newer native dependency is not relicensing that snapshot.

# Historical compatibility — @b2b/core 0.3.0

The historical 2.23.0 candidate targets **Medusa 2.23.0**, UI **4.3.0**, React **19.3.1** and React Router **7.18.5** where declared. The component campaign used **Node 24.14.1**, **npm 11.21.3** and **PostgreSQL 16**. That historical campaign used **TypeScript 6.0.3**. Native UI 4.3.0 includes `cva@1.0.0-beta.12`, whose optional TypeScript peer requires version 6 or newer when TypeScript is installed; 5.9.3 does not satisfy it. Use the qualified 6.0.3 compiler and verify `npm ls --all` after strict installation. Generated Vite 7 storefronts also pin development esbuild 0.28.2 for the native Vite 8 Admin peer; the storefront keeps its own compatible nested esbuild without overrides. Compiler upgrades and reuse of earlier runtime journeys require the separate compiled-output, asset and runtime-contract identity receipts. `engines.node >=22.22.0` is a declared minimum; Node 22 has not been qualified.

| Surface on the historical 2.23.0 candidate | Status |
| --- | --- |
| Eleven component builds, backend/Admin/types declarations | Passed in the component campaign; not an application integration verdict |
| Historical backend unit campaign | 732 passed, zero failed, one configuration-specific skip across ten backend packages; Dashboard and application journeys have separate receipts |
| Core clean build; two native 2.23.0 patches | Clean build passed; six targeted native patch unit tests passed |
| Fresh/upgrade SQL migrations and HTTP positive/negative scenarios | Uniform archive candidate 9 (`ee632c2`): 188 HTTP checks / ten scenarios passed; fresh/replay and seven upgrade cases passed earlier on the same schema. Bank/Company Payment Options/schedules added 402 HTTP checks; Weight Shipping and Consignment native logistics/sales/returns/recovery passed in their dedicated composition |
| Five application compositions, native Admin/UI and browser journeys | Five generated starters passed real Node24 CLI, migrations, seed and 298 HTTP assertions. Rebuilt TS6 archive candidate 11 passed native Admin and Manta creation/edit/copy, save-shipping then publish without reload, messages and PDF/XLSX downloads (7 scenarios each); page/login/minimum checks passed 21 each, price/promotion targeting and navigation modes passed. Customer → merchant native item edit/publication → customer acceptance passed with the same native Order ID (4 scenarios). Ten generated-starter browser recipes passed across all five profiles, with native Admin/Core and Core+Dashboard tested separately; supplier Native/Manta each passed the four-step RFQ negotiation and acceptance with the same native Order. This TS6 campaign replayed all ten UI recipes rather than reusing the earlier bundles; every consumer passed npm ls --all, physical archive checks, fresh/replay migrations, seed and HTTP checks. Runtime and generated-starter source 910f2e2, actual archive source 11c6d8f and helper hashes are identified separately in the receipts |
| Process/Redis restart | Candidate 6 passed idempotent HTTP checkout recovery after backend/Redis interruption, with a new SDK parent and the default in-memory workflow engine; same-parent persistent-engine recovery is not qualified |
| Independent archive compositions | Documents-only passed with Core/engine physically absent; Quotation-only and Sales-only backend compositions passed with the opposite facade physically unresolvable: RFQ or merchant draft publication, customer acceptance and replay preserved the same native Order, while initiation through the disabled facade was refused. Those receipts cover backend journeys, not a separate facade-only Admin UI campaign. A native Bank+Weight composition passed with Core/engine/payment-options physically unresolvable: 41 HTTP checks, two persisted Orders, native calculated Weight shipping and one idempotent Bank receipt/capture; post-receipt native completion refusal and authenticated Bank cart recovery are documented separately. Candidate 10 eleven-archive physical byte preflight, shared provider identity and backend boot passed. Core backend/source/schema and public-declaration identity carries forward through candidate 11. Full archive comparison found only twenty rebuilt Admin entries and two development compiler metadata changes; all new consumer Admin interfaces were therefore replayed separately |
| Volume performance and full final archive reader | Carts passed at 100/10k/100k: 12 SQL requests independent of page size and p95 below 500ms. Orders passed 100/10k/100k on candidate 10, with 100k full native Orders and 100k Companies, native projection equality and p95 below 500ms. Companies passed 100/10k and a separate 100k Search/aggregation surface profile with 10k complete Orders concentrated on its 20-row page; that profile does not claim 100k concurrent Orders. An independent reader installed the actual Core/engine/Quotation/Sales archives in a native host without the optional Bank/payment-options/Documents/Purchase/Dashboard packages, then added Documents/Purchase through strict npm installation. Fresh/replay migrations, Admin/backend builds, Company pricing and shared-cart ownership/revocation, native checkout replay, RFQ and merchant proposal acceptance, a public extension allow/refusal, four real PDF/XLSX/CSV/custom-JSON outputs, private downloads, idempotency, published-offer access/revocation and shop/Company/cart minimum overrides passed. This host reused an explicitly provisioned frozen native/third-party graph; it is not a fresh-registry resolution claim. Distribution receipts must match the final documentation-only archive checksums to their installation and identical-runtime evidence. Orders uses an explicit native-relative budget (native measured +2); the historical absolute budget of 10 SQL failed and is not claimed passed |

Legacy 2.22.5 unit suites and application receipts do not qualify this 2.23.0 candidate. No production readiness or registry publication is claimed. The final source SHA, archive checksum and independent installation receipt must identify the actual distributed bytes; page count and component builds cannot substitute for those checks.

## Historical 2.23.0 declared peers

The following constraints belong to the historical 2.23.0 edition. For the current local archive, use its own `package.json` and the active installation page; do not install the historical pins below. React is pinned to 19.3.1 in the component campaign within the declared range.

| Package | Constraint | Requirement |
| --- | --- | --- |
| `@medusajs/framework` | `2.23.0` | Required |
| `@medusajs/medusa` | `2.23.0` | Required |
| `@medusajs/admin-sdk` | `2.23.0` | Required |
| `@medusajs/ui` | `4.3.0` | Required |
| `@medusajs/icons` | `2.23.0` | Required |
| `react` | `^19.3.1` | Required |
| `react-dom` | `^19.3.1` | Required |
| `react-router-dom` | `7.18.5` | Required |
| `@medusajs/dashboard` | `2.23.0` | Required |
| `@medusajs/draft-order` | `2.23.0` | Required |

## Historical 2.23.0 native fixes and provenance

Le jeu historique 2.23.0 exigeait exactement `@medusajs/core-flows@2.23.0` et `@medusajs/medusa@2.23.0`. Appliquer les deux fichiers `.patch` du dossier `compat/` du package une seule fois avec patch-package dans l’application consommatrice. Ce relevé décrit les octets historiques ; les correctifs actifs 2.23.1 sont indiqués dans [installation](installation.md) et `compat/README.md`. Une autre version impose une nouvelle comparaison des archives et une qualification ; ne pas renommer les fichiers pour contourner cette vérification.

- Core flows : conserver le Customer projeté par le hook de prix dans la livraison et la modification de quantité ; charger `product.shipping_profile.id` et invalider le cache sur changement des liens de profil pour les articles physiques sans gestion de stock. Défauts toujours présents dans l’archive officielle 2.23.0 inspectée.
- Medusa : DELETE dismiss-items utilise le workflow de suppression de réception au lieu du workflow de demande de retour. Défaut toujours présent dans l’archive officielle 2.23.0 inspectée.
- Draft Order : **aucun patch 2.23.0**. L’archive fournit les sept fichiers compilés `.medusa`, dont les deux exports Admin. Le défaut d’archive 2.22.5 est corrigé dans la distribution 2.23.0 ; construire et vérifier l’Admin intégré reste nécessaire. Aucun menu personnalisé n’est ajouté.

`compat/native-2.23.0-provenance.json` donne les URLs publiques npm, les intégrités SHA512 vérifiées, les SHA256 des archives et les empreintes des fichiers avant/après correctif. Les patchs ont été régénérés depuis ces bytes natifs. `compat/LICENSE.medusa.txt` conserve la licence MIT de Medusa. Les sources Core/Dashboard déjà vendues dans la suite restent issues de **2.22.5**, même si l’hôte consomme 2.23.0 ; ces patchs ne changent pas leur provenance.

Le sous-dossier `compat/2.22.5/` conserve les trois patchs et la provenance Draft historiques, hors du jeu actif : ils ne doivent pas être appliqués sur 2.23.0 ni sur 2.23.1. Les tests `tests/native-compat-223.test.mjs` vérifient les contrats ciblés si `NATIVE_COMPAT_ROOT` désigne un dossier contenant `core-flows/`, `medusa/`, `draft-order/` extraits. Ils ne remplacent pas les scénarios réels prix Draft, checkout physique, workflows persistés et compilation Admin.

## Historical compatibility record

The following record describes earlier source candidates and environments only. Its successful tests, providers, compositions and limitations are retained for provenance; they do not supersede the current matrix above. Version-specific older installation advice is not an installation recipe for this edition.

# Compatibilité et qualification

[Référence](index.md) · [Installation](installation.md) · [Bilan vérifié](verification.md) · [Use cases](use-cases.md)

## Baseline qualifiée

La baseline technique du 9 novembre 2026 est qualifiée sur **Medusa 2.22.5**, ses paquets natifs alignés, **UI 4.2.12**, **Node 24.14.1**, **npm 11.7.0** et **PostgreSQL 16**. Elle exige les **trois patchs natifs** livrés et les tables Core/natives colocalisées. Les peers exacts sont dans `package.json` ; ne pas prendre une UI plus récente sur la seule base de `latest`. `engines.node` indique un minimum de compatibilité, pas une preuve sur toutes les versions Node admises.

Le [bilan daté](verification.md) identifie la source et les résultats de la baseline. Le Core conserve sa propre version de package, distincte de Medusa. Une autre version, un autre patch, une nouvelle composition ou une reconstruction d'archive demande des contrôles sur ses octets exacts. Les guides historiques sur 2.22.2 ne suffisent pas à eux seuls à prouver 2.22.5 ; un upgrade réel a été joué dans la baseline.

## Matrice des profils

| Recette | État acquis dans la baseline | Limite à conserver |
| --- | --- | --- |
| Core seul | Consommateur indépendant : archive installée, migrations, backend, Order/Draft marchands, contact sans Customer fictif et refus d'accès. | Ce test indépendant porte sur le backend ; il ne qualifie pas à lui seul Admin visible, conversion Draft ou checkout Store complet. |
| company-shop | Backend + Store desktop/mobile, achat public/Company ; Admin complet et sauvegarde/restauration. | Appartenance ne donne aucune remise professionnelle implicite. |
| reseller-portal | Backend + Store desktop/mobile, profil privé et conditions commerciales de recette. | L'application cible doit conserver son admission et protéger aussi les voies natives et l'ouverture de Company. |
| retail-reseller | Backend + Store desktop/mobile, contexte personnel/pro selon le profil. | Canaux/catalogues/caches et politique d'accès restent à configurer dans chaque application. |
| professional-supplier | Backend + Store desktop/mobile ; Admin complet dans la composition fournisseur. | Les add-ons et providers testés ne se remplacent pas par des services réels sans nouvelle recette. |
| complete-commerce | Backend + Store desktop/mobile sur la composition complète retenue. | Ce nom ne couvre pas toutes les combinaisons possibles de plugins. |
| Weight Shipping / Consignment | Builds, types et tests unitaires dans la suite. | Leurs interfaces dédiées ne sont pas qualifiées par les cinq starters. |
| Autres consommateurs affectés | Sélection selon imports, hooks, links et contrats touchés. | À qualifier selon l'impact, même sans dépendance déclarée. |

Ces noms ne sont pas des modes activés dans les options Core. Le labo de développement n'est pas nécessaire à la lecture ou à l'intégration du package. Une recette ne peut pas masquer une règle qui doit appartenir au Core. [Adoption](adoption.md) distingue les responsabilités de chaque usage.

Pour votre reçu, consigner archive/empreinte, versions natives, provider/configuration et statut par surface : migration neuve, upgrade, HTTP positif/négatif, Storefront desktop/mobile, checkout, Admin, export, dashboard et reprise. Un catalogue HTTP positif ne qualifie pas paiement, dashboard ou reprise. Conserver les limites et contrôles sans preuve.

## Providers et contraintes

Les paiements manuels/simulés ne certifient aucun PSP, mandat, banque ou webhook réel. La reprise Redis prouvée intervient dans le subscriber **après commit checkout** ; elle ne prouve pas toutes les interruptions avant commit ni tous les profils multi-instance. Les providers locaux non durables ne garantissent pas la reprise après crash.

Search local PostgreSQL ne qualifie pas Medusa Cloud. Enterprise/RBAC avec licence n'est pas qualifié en runtime par la seule présence de `authorize()`. Holding/filiales, départements, budgets et approbations restent des extensions à cadrer, sans prise en charge déduite d'une CompanyGroup.

Les plugins de banque, paiement Company et proposition participent aux compositions indiquées. Tout ajout de livraison au poids, Consignment ou autre provider demande ses versions/archives et scénarios propres.

## Dashboard et diffusion

Le dashboard natif a été corrigé et rejoué dans la baseline ; sa preuve reste distincte des tables Orders et du build Admin. Une application qui modifie filtres, agrégats, date/devise/locale ou périmètre de commandes doit rejouer ce scénario avec rôle, données natives, capture et assertions. La séparation B2C/B2B des listes/export Orders affecte tous leurs consommateurs.

La qualification technique est locale, bornée aux profils ci-dessus. La diffusion officielle exige toujours licence, registre/dépôt et canaux effectivement définis, puis un reçu sur l'archive distribuée. Les contrôles applicables de qualité, sécurité, migrations et performance, la documentation dans le vrai tarball et l'intégration indépendante restent nécessaires pour un nouveau candidat. Voir [distribution](release.md).
