# Négociation intégrée — Core 1.0.3

[Référence](index.md) · [Installation](installation.md) · [Migration](operations.md#passer-du-moteur-séparé-au-core-103)

Le backend auparavant distribué dans `@b2b/proposition-management` est fourni directement par Core. Quotation et Sales Proposals utilisent le Core sans installer un troisième plugin technique. Leurs interfaces sont livrées par `@mantajs/quotation@1.0.0` et `@mantajs/sales-proposals@1.0.0`. Aucun menu ni widget de négociation n'est ajouté au Core.

Les identités persistantes `b2b_proposition_management` et `b2b_offer_delivery`, les tables, les migrations et les IDs de dossiers/drafts restent conservés. Le changement de propriétaire du code n'autorise ni suppression des tables, ni réinitialisation des migrations. L'ancien plugin ne doit plus être déclaré parallèlement à Core 1.0.3.

Le point d'entrée backend documenté devient `@mantajs/core/negotiation`. Les imports de l'ancien package ne sont pas des alias de compatibilité ; mettre à jour les appelants. Les imports techniques `@mantajs/core/negotiation/lib/*` ne sont pas des primitives stables ni des routes authentifiées. Le contrat commercial actuel et son raccord Draft/Order sont conservés ; ce déplacement ne crée pas un moteur universel de workflows.

Le candidat et ses archives demandent une qualification propre, y compris upgrade depuis le moteur séparé et refus des accès natifs de contournement. Cette référence ne revendique ni publication npm ni qualification production achevée. La diffusion publique passe par npm après autorisation et vérification du registre. Licence [MIT](../../LICENSE), notices natives conservées dans les packages propriétaires de leurs interfaces.

Signaler un défaut avec versions, empreintes et scénario expurgé via le support de l'application ou du distributeur. Ne pas joindre de jetons, secrets ou données client privées.
