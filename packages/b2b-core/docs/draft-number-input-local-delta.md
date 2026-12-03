# Correction locale du champ de quantité Draft

Le snapshot commercial du Core est généré depuis les sources natives Medusa **2.23.1**, décrites par [leur provenance](../PROVENANCE/draft-order-2.23.1.json). Les écrans embarqués et leurs entrées sont identifiés par [le relevé de génération](../PROVENANCE/commerce-screens-2.23.1.json).

Le champ natif 2.23.1 ne possède pas de maximum implicite. L’adaptation locale `min-w-0` permet au champ numérique de rétrécir dans son conteneur. Les maximums explicites, minimums, pas, validation, clavier et boutons restent ceux du composant natif.

Les contrôles de composant historiques ne qualifient pas une nouvelle archive. La recette intégrée du candidat doit saisir 123, quitter le champ, sauvegarder, recharger et lire la quantité persistée ; vérifier aussi maximum explicite, erreurs de saisie, clavier et lisibilité desktop/mobile. Le reçu de livraison distingue ce parcours du simple rendu d’un composant.
