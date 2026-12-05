# Compatibilité — négociation de Core 1.0.3

[Référence](index.md) · [Installation](installation.md) · [Compatibilité Core](../compatibility.md)

| Élément | Cible de cette édition |
| --- | --- |
| Moteur backend | Fourni par `@mantajs/core@1.0.3` |
| Plugins métier | `@mantajs/quotation@1.0.0`, `@mantajs/sales-proposals@1.0.0`, seuls ou ensemble |
| Medusa/framework/Admin SDK et paquets natifs déclarés | 2.23.1 |
| UI | 4.3.1 |
| React / React DOM | 19.3.1 dans les parcours cibles |
| React Router | 7.18.5 |
| Outils de qualification cibles | Node 24.14.1, npm 11.21.3, TypeScript 6.0.3 |
| Persistance | PostgreSQL, modules natifs et Core colocalisés |
| Dashboard | Manta Dashboard 1.0.2 facultatif, composition à vérifier séparément |

Le minimum Node déclaré n'est pas une qualification de toutes les versions admises. Conserver les peers natifs alignés et une seule identité React/ExtensionContext. Aucun fichier natif Medusa ni paquet installé n'est à patcher ou réécrire après installation.

Core seul embarque les modules et protections backend sans ajouter d'écran de négociation ni activer une origine métier. Chaque plugin actif apporte ses interfaces ; un plugin tiers peut enregistrer une capacité backend avec le contrat public. Cette édition conserve les statuts, DTO et règles commerciales historiques. Elle ne promet pas un workflow arbitraire, des approbations multiples ou un moteur ACL supplémentaire.

Documents, Company Payment Options, Bank Transfer et Sales Representative sont des intégrations facultatives avec leurs propres versions et reçus. L'absence de Sales Representative n'active ni profil commercial ni filtrage de portefeuille. La présence d'un package ne qualifie pas ses providers externes. Le paiement système synthétique ne constitue pas une preuve PSP réel ; Linux/OSS ne qualifie pas Enterprise/RBAC, SMTP, S3, Medusa Cloud Search ou un SLA.

Le reçu final doit lier SHA, archives et empreintes aux installations Core seul, chaque plugin seul et les deux ensemble, aux migrations neuve/upgrade/rejeu, aux refus d'accès, à la concurrence/reprise et aux interfaces intégrées. Les preuves des anciennes éditions du moteur séparé restent historiques. Aucun ancien compteur ou capture ne remplace la qualification de cette composition. La disponibilité npm doit être vérifiée après une publication distinctement autorisée.
