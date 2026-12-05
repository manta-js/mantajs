# Négociation backend — Core 1.0.3

[Référence Core](../index.md) · [Compatibilité](compatibility.md)

Le moteur de négociation est fourni par `@mantajs/core@1.0.3`. Il conserve les dossiers commerciaux, leurs révisions, la photographie publiée, les décisions et les protections de concurrence/reprise. Il s'appuie sur les Draft Orders natifs Medusa. Il n'ajoute aucun menu, page ni widget de négociation au Core.

`@mantajs/quotation@1.0.0` apporte les demandes de devis initiées par l'acheteur ; `@mantajs/sales-proposals@1.0.0` apporte les propositions initiées par le marchand. Chaque plugin livre son interface et active son origine ; les deux utilisent une seule instance du moteur. Une application peut aussi activer une origine depuis un plugin backend propre avec le [contrat d'extension](extensions.md).

Pour intégrer : [domaine](overview.md), [installation](installation.md), [API](api.md), [recettes](use-cases.md). Pour étendre : [données](data.md), [exports et frontières](extensions.md), [sécurité](security.md). Pour exploiter : [reprise](operations.md), [compatibilité](compatibility.md), [version](release.md). La [référence détaillée](reference.md) décrit transfert, suivi et confirmation. [Documents](documents.md) et [notification](delivery.md) sont des intégrations facultatives.

Cette édition conserve le workflow commercial existant, ses statuts et son raccord Draft/Order. Elle ne constitue pas un moteur universel de workflows, de validations multiples ou de signature. Les recettes décrivent les vérifications attendues ; seul le reçu de livraison du candidat exact atteste celles réellement exécutées. Aucune disponibilité npm n'est affirmée par cette documentation candidate.
