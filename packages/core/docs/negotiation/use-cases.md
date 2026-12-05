# Recettes synthétiques

Préparer une application de test avec les plugins et providers décrits dans [installation](installation.md), une Company active, un Customer Buyer actif, ses adresses, un User marchand et un panier avec produits disponibles. Conserver les IDs réellement retournés ; remplacer toutes les variables des exemples. Utiliser des providers de paiement de test.

## Demande depuis panier transféré

Activer `customer_initiated` via l'Admin. Lire le preview avec une session Customer et conserver `fingerprint`. Envoyer le transfert avec une clé idempotente persistée avant le POST. Vérifier un seul dossier et le message initial ; rejouer avec même clé et corps, vérifier le même résultat. Pendant 202, garder le pointeur panier et reprendre le statut ; après succès, détacher le seul pointeur correspondant à la source. Vérifier que le panier source n'est plus commandable et qu'un nouveau panier reste éditable. Voir [API](api.md).

## Proposition marchande

Créer une préparation depuis Draft orders avec la Company et les composants natifs. Vérifier son absence en liste/détail Store. Compléter contact et livraison, puis utiliser Make available / share pour adopter le même draft. Si Payment Options est installé, configurer aussi les conditions Company avant publication. Le client voit le snapshot, envoie un message ou demande un changement ; le marchand édite et republie. Pendant une révision, le dossier reste dans Sales proposals et le Store conserve le dernier snapshot publié, sans possibilité d’accepter la révision de travail. L'accord confirme une seule fois et conserve le même ID natif devenu Order. Vérifier paiement différé séparément d'un paiement reçu.

## Refus et protections

Refuser une offre côté client, puis vérifier qu'aucune conversion n'a lieu. Rejouer les lectures/écritures avec un Buyer d'une autre Company et avec un Buyer révoqué ; vérifier les refus. Essayer la conversion native directe d'un draft lié, une révision périmée et un second transfert source : ils doivent être refusés. Ne pas rendre un panier transféré achetable après refus.

Nettoyage : arrêter seulement les processus et bases créés pour la recette, exporter les preuves expurgées, puis supprimer les données synthétiques via les APIs/services adaptés. Ne pas réutiliser les IDs d'une installation réelle.

## Shared negotiation panels

![Shared negotiation panels in the integrated Medusa Admin](images/admin.png)

This native Sales Proposal is the same draft created, edited and published through the real Admin UI in the creation/share scenario: revision 1, quantity 2 and EUR 160. The screenshot re-reads that published record; it was not published by an API fixture. The shared engine supplies its revision and document behavior through the Sales Proposals facade and adds no separate menu. Captured on Medusa 2.23.0 with synthetic data.
