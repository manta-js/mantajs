# Manta Core 1.0.0 — notes et distribution

[Référence](index.md) · [Compatibilité](compatibility.md) · [Installation](installation.md)

## État

**Candidat de diffusion 1.0.0**, cible exacte Medusa 2.23.1/UI 4.3.1. Le verdict final dépend des contrôles et du reçu de l’archive distribuée. Aucune disponibilité npm, dépôt public ou URL documentaire de cette édition n’est supposée. Le package fournit sa référence hors ligne et son manifeste de release.

## Changements de cette édition

- Contrat Cart→Draft précisé : `customer_id` optionnel et validé dans la Company ; choix inclus dans l’idempotence. Sans sélection, le créateur n’est retenu que s’il reste Buyer actif.
- Rejeu Cart→Draft fermé sur une opération incomplète : une Order native déjà créée avec un journal non `ready` donne HTTP409, avec état de préparation `needs_recovery`, sans finalisation automatique. Un résultat `ready` exige un reçu serveur d’achèvement v1, une attribution et un placement intègres, et un éventuel gel de transfert terminal cohérent. Le reçu couvre le traitement initial des promotions sans interdire leurs modifications légitimes ultérieures. Un ancien `ready` sans reçu donne `needs_recovery`, sans migration automatique.
- Documentation des paginations distinguant Orders Admin (défaut 15) et listes Store `Page` (défaut 20), et limites de reprise explicites.
- Référence publique courante séparée de ses preuves historiques ; exemples d’authentification sans secret de repli connu et références de provenance portables.

Ces points décrivent le candidat et les corrections en cours de qualification, pas un compteur de tests acquis. Les autres corrections de runtime du lot sont à rapprocher du reçu final et des changements réellement livrés.

Cette édition npm conserve Core1.0.0 et les comportements métier qualifiés. Les noms publics deviennent @mantajs/core et @mantajs/dashboard. Le reçu distingue les différences brutes de noms, l’identité normalisée et les contrôles actuels du raccord d’installation.

## Mise à jour vers 1.0.0

1. Identifier la version, les patchs, les add-ons, les schémas et les providers de départ ; lire [migrations et pertes possibles](operations.md).
2. Sauvegarder base/configuration/archives et restaurer une copie isolée. Répéter l’upgrade et le rejeu avant de toucher une base à conserver.
3. Aligner les paquets natifs sur 2.23.1 et appliquer uniquement les deux patchs actifs. Conserver le lockfile strict ; ne pas forcer une résolution de peers incompatible.
4. Rapprocher les checkouts en cours, les gels de panier et les journaux CartDraftPreparation, y compris les anciens `ready` dépourvus de reçu d’achèvement v1 : ils restent refusés jusqu’à rapprochement, sans migration automatique. Ne pas attendre de 1.0.0 la réparation automatique d’une opération partielle historique.
5. Rejouer les intégrations, refus, stocks/paiements, workflows et interfaces des consommateurs affectés avec les archives finales.

Le passage major invite à relire les contrats publics, y compris les ressources Company partagées, la segmentation des routes Admin natives, l’identité de l’acteur courant, les snapshots et les imports privilégiés. Retirer le plugin ou supprimer une table n’annule pas une commande, un paiement ou un transfert.

## Licence et signalement

Core est fourni sous [licence MIT](../LICENSE), avec les licences/notices natives conservées. Le distributeur doit joindre l’identité et les empreintes des archives, la compatibilité réellement qualifiée et son canal de support. Pour signaler un défaut, fournir version, scénario synthétique, attendu/observé et logs expurgés ; ne pas publier de credential ou donnée client. Aucun SLA ni canal privé de divulgation inventé n’est fourni par ce texte.

Les [anciennes notes](release-history.md) restent attachées à leur édition d’origine.
