# Modèles, liens et invariants

`b2b_proposition` appartient à une Company et désigne son Customer destinataire. `draft_order_id` est unique : le draft Order natif est converti sous le même ID ; `order_id` est rempli à confirmation. `origin` distingue initiateur marchand/client ; `intent` distingue quote/assistance/prepared_order ; `entry_mode` distingue direct/copy/transfer. Ces dimensions ne remplacent pas le statut.

Statuts : `draft`, `requested`, `published`, `changes_requested`, `confirmed`, `withdrawn`, `customer_rejected`, `merchant_rejected`. `revision` est la révision des conditions ; `published_snapshot` contient l'offre publique. Le suivi a sa propre version `follow_up_version`, indépendante des prix. Le responsable est un User marchand natif ; les notes et le journal sont privés.

`b2b_quote_message` contient auteur, type d'auteur, révision et texte. `b2b_proposition_note` et `b2b_proposition_followup_entry` conservent notes et journal. `b2b_quote_settings` règle les origines autorisées.

`b2b_cart_transfer` est une saga durable : clé idempotente unique par Company/acteur/clé, une seule opération vivante par panier. `operation_version` protège les écritures ; `settled_at` marque la stabilisation finale. Le Core possède le gel d'achat, le transfert commercial et le dossier de négociation. `b2b_commercial_event` déduplique les faits par `dedupe_key` ; sa présence ne prouve aucun envoi.

Les migrations importées sont additives ; leurs méthodes `down` peuvent supprimer les colonnes/tables du module. Ne pas confondre désinstallation du package et rollback des données. Un dump PostgreSQL et sa restauration éprouvée sont nécessaires avant upgrade. Les identifiants natifs, contacts, adresses, messages et snapshots contiennent des données personnelles. Aucune purge/rétention automatique ni anonymisation n'est fournie : l'application doit définir sa politique et protéger aussi les sauvegardes.


## Phase commerciale distincte de l’Order natif

`Proposition.stage` : preparation, negotiation, ordered, closed. `engaged_at` conserve le premier événement réel de demande/publication ; une nouvelle révision status=draft ne ramène jamais le dossier à preparation. La migration reprend l’historique existant et n’invente pas une date d’envoi. `customer_id` est nullable pour une préparation marchande sans compte Customer ; une origine client exige toujours l’identité Buyer authentifiée. Le suivi privé initial est inactive, sans acteur attendu. Aucune colonne propriétaire n’est ajoutée à l’entité native Order.

`published_snapshot` reste la version visible au client pendant l’édition de travail ; le Store ne reçoit jamais les lignes privées courantes, les notes internes ni le journal marchand. L’acceptation est bloquée pendant une révision non publiée. La conversion conserve l’ID du draft natif et le dossier conserve son historique.

`revision_in_progress` indique une version commerciale de travail, pas une édition native encore ouverte. Le marchand doit pouvoir la publier après sauvegarde. Le serveur vérifie séparément les OrderChanges natifs pending/requested et refuse leur publication tant qu’ils ne sont pas sauvegardés ou annulés.
