# Approvals dans Medusa Admin

Le marchand consulte les demandes d’approbation des entreprises et configure l’autonomie mensuelle des Employees. Les Buyers décident depuis leur propre compte entreprise. Le marchand ne peut ni approuver ni refuser une demande à leur place.

Ouvrez **Approbations** pour consulter les demandes, par pages de 20. Filtrez par entreprise, Buyer ou état. Un clic sur une ligne ouvre les détails, l’instantané des produits et l’activité enregistrée. Les noms d’entreprise et de Buyer sont du texte simple. L’instantané décrit la demande au moment de sa soumission ; le passage de commande vérifie toujours les prix, le stock et le panier approuvé.

Ouvrez **Réglages → Approbations** pour configurer l’autonomie mensuelle. Choisissez une entreprise, un Employee actif, une devise et un plafond décimal exact dans l’unité principale de la devise. Par exemple, `500.25` EUR correspond à 500 euros et 25 centimes. `0` ne permet aucune commande autonome. Les anciens plafonds restent visibles si le Buyer devient Admin ou inactif ; ils ne sont plus modifiables dans cet état. Les Admins d’entreprise disposent d’une autonomie illimitée ; une politique Employee ne limite pas un Admin. Les budgets des devises restent séparés. Modifier le plafond ne remet pas à zéro les dépenses mensuelles déjà engagées.

La consultation exige la permission native `b2b_company:read`. L’enregistrement d’un plafond exige `b2b_company:update`. Les sélecteurs d’entreprise et de Buyer respectent également les droits natifs. Une erreur laisse une action de nouvelle tentative ; un échec d’enregistrement conserve les valeurs du formulaire.

Cet Admin candidat utilise les composants natifs Medusa de tableau, panneau, formulaire, devise et permissions. Les tests de composants dans le navigateur utilisent des réponses HTTP contrôlées. Ils ne prouvent ni un checkout connecté, ni la remise d’un email, ni une décision d’approbation dans le storefront. Consultez le reçu de qualification pour les versions exactes du runtime et du backend.
