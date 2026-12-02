# Correction locale du champ de quantité Draft

Le snapshot commercial du Core conserve sa provenance Medusa **2.22.5**, décrite par `../PROVENANCE/draft-order-2.22.5.json`. La cible runtime **2.23.1** ne réattribue pas ces sources.

Deux corrections locales préservent les entrées natives : retirer le maximum implicite de100 quand le formulaire ne fournit aucun maximum, et permettre au champ numérique de rétrécir dans son conteneur avec `min-w-0`. Les maximums explicites, minimums, pas, validation, clavier et boutons restent ceux du composant. Le champ natif2.23.1 ne possède pas non plus de maximum implicite.

Les hashes avant/après, la comparaison native et les identifiants portables de preuve sont dans `../PROVENANCE/draft-number-input-local-delta.json`. Le dossier de qualification du distributeur conserve les preuves privées ; elles ne sont pas requises pour installer le plugin.

Les contrôles de composant historiques ne qualifient pas une nouvelle archive. La recette intégrée du candidat doit saisir123, quitter le champ, sauvegarder, recharger et lire la quantité persistée ; vérifier aussi maximum explicite, erreurs de saisie, clavier et lisibilité desktop/mobile. Le reçu de livraison distingue ce parcours du simple rendu d’un composant.
