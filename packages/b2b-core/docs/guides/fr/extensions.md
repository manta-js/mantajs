# Étendre le Core

Choisissez entre écouter des événements, ajouter de la logique métier et composer une intégration.

@mantajs/core 1.0.0 · Medusa 2.23.1

## Réagir à une action terminée

Utilisez un subscriber pour réagir à une action, par exemple synchroniser une entreprise ou notifier un service. Suivez le nom et la version de payload documentés. Prévoyez la reprise et une clé d’idempotence si le handler écrit dans un service externe.

## Ajouter une règle métier

Utilisez un hook de workflow prévu ou enregistrez une B2BExtension typée si votre code doit intervenir dans l’opération. Vérifiez dans le contrat les étapes qui acceptent une validation ou un enrichissement avant de développer une extension.

## Références

- [extensions](../../extensions.md)
- [integration-recipes](../../integration-recipes.md)
- [operations](../../operations.md)
