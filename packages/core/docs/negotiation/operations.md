# Exploitation et reprise

Le job `b2b-recover-cart-transfers` tourne chaque minute et examine au plus 25 transferts interrompus par passage. Il réutilise locks, lease et fencing. `needs_recovery` et `conflict_detected` nécessitent une revue humaine ; ils ne sont pas repris automatiquement. Les logs du worker exposent comptes, IDs et codes, sans snapshots client. Surveiller ces files, transferts durablement non stabilisés et échecs de reprise.

La confirmation tient une exclusion PostgreSQL pendant l'opération ; Redis seul ne fournit pas cette garantie. Une connexion SQL perdue ne clôt pas une opération déjà envoyée à un PSP. Une compensation différée peut nécessiter une intervention humaine ; aucun worker ne la reprend. Voir les limites détaillées dans la [référence](reference.md#commercial-writes-and-confirmation-commit).

Avant upgrade : suspendre les écritures, sauvegarder PostgreSQL/configuration, installer ensemble les archives compatibles, migrer une copie synthétique représentative, comparer dossiers/messages/liens natifs, rejouer les parcours, puis appliquer la procédure de livraison de l'application. Vérifier migration neuve et upgrade séparément. Conserver le reçu et les empreintes des archives.

Pour retirer un plugin métier : traiter les transferts ouverts et gels, exporter les dossiers et désactiver ses appelants. Le moteur, ses jobs et les protections des drafts liés restent dans Core ; ne pas retirer ces protections. Les dossiers d’une origine absente deviennent indisponibles par les API ; réinstaller son plugin compatible doit permettre de les retrouver. Ne pas supprimer les tables ni libérer un panier transféré par CRUD. Une Order native conserve son identité. Retirer Core lui-même exige un plan de migration des données et de remplacement des protections ; le rollback SQL des tables métier peut détruire les négociations.

Aucun budget de volume/latence ni exploitation multi-instance complet n'est qualifié par cette reprise. Les mesures doivent comparer même dataset, même composition et même environnement.

## RFQ Customer actor and native edit history

Customer-initiated drafts keep the Customer as the business actor in the Company
OrderContext and quotation history. Medusa's native `OrderChange.confirmed_by` is a
User reference: automated shipping/promotion edits performed during an RFQ leave
that nullable reference empty. Merchant edits continue to record the actual User.
This applies to both RFQ copies and the historical engine cart-transfer path. No
synthetic User or merchant impersonation is needed.

Upgrading prevents new invalid references; it does **not** rewrite historical
native OrderChanges. An older RFQ can still fail when the native Items editor
resolves `confirmed_by` containing its Customer ID. Preparing or saving the offer
again does not necessarily remove the earlier invalid history entry. Do not clear
quotation `confirmed_by`, Customer ownership, OrderContext or commercial history:
those fields describe a different business actor and remain valid.

For an affected existing offer, pause writes and preserve a database backup and the
exact offer/order/change IDs. Inspect only that offer's linked native OrderChanges.
A narrowly scoped correction can use the public Order module's
`updateOrderChanges({ id: affectedChangeId, confirmed_by: null })`; PostgreSQL table
writes and broad ID-prefix replacements are not required. Before an operator runs
such a correction, establish that the offer originated from a Customer, the change
belongs to its linked draft, the stored reference equals the known initiating
Customer, and no native User with that ID exists. A failed lookup caused by an
unavailable service is not evidence of a missing User. Retain before/after evidence
and verify native Items reads, lines, delivery, quotation provenance and Company
OrderContext afterward. Never replace the value with an unrelated merchant User.

The integration regression `tests/integration/rfq-native-actor.ts` exercises native
workflow creation and this single-change native module correction on synthetic
PostgreSQL data. It does not constitute an automatic production repair command or
qualify a bulk backfill. Each deployment needs a reviewed, explicitly scoped
operator procedure before reopening affected historical offers.

## Passer du moteur séparé au Core 1.0.3

1. Suspendre les écritures et les workers de l'ancienne application. Sauvegarder la base, la configuration, le lockfile et les archives actuellement installées ; vérifier leur restauration sur une copie isolée.
2. Installer ensemble Core 1.0.3 et les versions compatibles des plugins utilisés. Remplacer les anciens noms des deux plugins par `@mantajs/quotation` et `@mantajs/sales-proposals` dans la configuration. Retirer la déclaration `@b2b/proposition-management` : Core enregistre désormais lui-même ces modules, hooks, jobs et protections.
3. Conserver les identités `b2b_proposition_management` et `b2b_offer_delivery`, les tables et le journal des migrations. Ne pas exécuter de désinstallation destructive de l'ancien module ; ne pas renommer les IDs de dossiers, drafts ou commandes.
4. Exécuter `npx medusa db:migrate`, puis un rejeu. Comparer les dossiers, révisions, messages, gels, demandes d'envoi et liens natifs avant/après. Construire l'Admin et rejouer les parcours positifs/négatifs avant de reprendre les écritures.
5. Vérifier qu'un seul moteur et une seule instance de chaque job/policy sont enregistrés. Les anciens imports de l'application doivent pointer vers les nouveaux exports Core documentés.

En cas de rollback, arrêter les écritures et restaurer ensemble le code, la configuration et la sauvegarde validée avant de rouvrir l'application. Un retour de version du package seul ne restaure pas des données modifiées entre-temps. Ne pas lancer deux applications anciennes/nouvelles contre la même base pendant cette opération. La recette d'upgrade doit être exécutée sur le candidat exact ; cette procédure ne prétend pas qu'elle l'a déjà été.

## Shipping promotion context

Shipping discount refresh uses the same server-owned Company, Company groups,
commerce type and registered promotion extensions as order promotion evaluation.
A buyer-supplied group or a personal Customer group cannot grant a Company
discount. Applications that extend promotion context should use the existing
order promotion extension contract; no facade-specific hook is required.

When qualifying a shipping promotion, compare the Cart, the linked draft, the
private revision and the published snapshot. Include an eligible Company and a
Company outside the required group. A private edit keeps the previously published
snapshot until a new publication. These are verification requirements, not a
claim that a particular deployment or provider has been tested.
