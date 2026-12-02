# Installer et étendre le Dashboard

Utilisez l’archive qualifiée, gardez votre configuration et exécutez le build Admin Medusa.

@mantajs/dashboard 1.0.0 · Medusa 2.23.1

## Installer le paquet

Vérifiez les versions exactes des dépendances Medusa. Installez l’archive Dashboard, exécutez la CLI en simulation et examinez le changement de configuration proposé. Appliquez-le, reconstruisez l’Admin puis vérifiez Settings > Commerce et une page entreprise avec le Core.

```bash
npm install @mantajs/dashboard@1.0.0
npx b2b-dashboard install
npx b2b-dashboard install --write
npx medusa build
```

## Ajouter des routes, widgets et adaptations

Les widgets et routes Admin existants utilisent la découverte habituelle de Medusa. Un plugin peut enregistrer une route B2B et une entrée de menu. Pour reprendre le code source du Dashboard, utilisez la commande eject puis indiquez le chemin de la copie à withB2BDashboard. La référence détaille la configuration, les limites et le retour arrière.

```bash
npx b2b-dashboard eject
```

## Références

- [dashboard](../../index.md)
