# Compatibilité du candidat Core 1.0.0

[Référence](index.md) · [Installation](installation.md) · [Vérification](verification.md)

## Cible exacte

| Composant | Cible de cette édition |
| --- | --- |
| Medusa et paquets natifs déclarés | 2.23.1, versions alignées |
| UI | 4.3.1 |
| React / React DOM | 19.3.1, une identité partagée dans l’Admin |
| React Router | 7.18.5 |
| Node / npm de la campagne | 24.14.1 / 11.21.3 |
| TypeScript de l’intégration | 6.0.3 |
| Base | PostgreSQL, tables natives et Core colocalisées |
| Patchs | Les deux patchs 2.23.1 de `compat/`, obligatoires |

`engines.node` fixe un minimum déclaré ; il ne certifie pas toutes les versions Node admises. Aucun support général de Medusa 2.22, 2.23.0, d’une version future ou d’une préversion n’est annoncé par cette édition. Ne pas élargir les peers ni appliquer un patch d’une autre version.

## Qualification et compositions

L’édition 1.0.0 est un candidat de diffusion. Son reçu final doit identifier le SHA, les archives et leurs empreintes, les configurations et les contrôles réellement passés. Les anciens compteurs unitaires/HTTP et captures ne remplacent pas ce reçu. L’installation indépendante, les migrations neuve/upgrade/rejeu, les refus d’accès, les parcours Admin/Store, la reprise et la performance ont leurs preuves distinctes.

Le Core fournit ses pages dans l’Admin Medusa natif. Dashboard 1.0.0 est facultatif et exige sa propre composition testée. Les scénarios `company-shop`, `reseller-portal`, `retail-reseller`, `professional-supplier` et `complete-commerce` décrivent des recettes, pas des modes Core activés ni une qualification implicite de tous les métiers. Chaque add-on/provider conserve sa version et ses scénarios propres.

## Limites à conserver

- Les providers de test ne qualifient ni PSP réel, banque, mandat ni webhook réel.
- Search PostgreSQL ne qualifie pas Medusa Cloud Search.
- Le profil communautaire ne prouve pas une intégration Enterprise/RBAC sous licence ; les règles natives restent à configurer et tester.
- Le Dashboard communautaire n’inclut pas les fonctions Enterprise ni Admin SSO.
- CompanyGroups sont des audiences commerciales, sans hiérarchie ni héritage de droits. Budgets, départements et approbations nécessitent une extension.
- La reprise d’une opération Cart→Draft partielle n’est pas automatique : [exploitation](operations.md#cartdraftpreparation--diagnostiquer-une-opération-partielle).

## Provenance

Les sources commerciales/Admin embarquées issues de Medusa 2.22.5 conservent cette provenance et leurs licences. Le raccord Draft natif 2.23.1 est documenté séparément. La cible runtime 2.23.1 ne réattribue pas ces snapshots. Voir les notices de `compat/` et la [correction locale des quantités](draft-number-input-local-delta.md).

Les campagnes antérieures restent dans [l’historique de compatibilité](compatibility-history.md).
