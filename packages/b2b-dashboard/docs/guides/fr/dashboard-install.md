# Installer et étendre le Dashboard

Installez la version npm exacte, gardez votre configuration et exécutez le build Admin Medusa.

@mantajs/dashboard 1.0.2 · Medusa 2.23.1

## Installer le paquet

Partez d’une [application Medusa 2.23.1 fonctionnelle](https://docs.medusajs.com/resources/create-medusa-app). Installez le paquet et enveloppez les options `admin` existantes de `medusa-config.ts` avec le helper. Construisez l’Admin, puis vérifiez Settings > Commerce et une page Company avec le Core.

```sh
npm install @mantajs/dashboard@1.0.2
```

```ts
import { withB2BDashboard } from "@mantajs/dashboard/config"
// defineConfig: wrap the existing admin options
admin: withB2BDashboard({ /* existing admin options */ })
```

```sh
npx medusa build
npx medusa develop
```

## Ajouter des routes, widgets et adaptations

Les widgets et routes Admin existants utilisent la découverte habituelle de Medusa. Un plugin peut enregistrer une route B2B et une entrée de menu. Pour reprendre le code source du Dashboard, utilisez la commande eject puis indiquez le chemin de la copie à withB2BDashboard. La référence détaille la configuration, les limites et le retour arrière.

```bash
npx b2b-dashboard eject
```

## Références

- [dashboard](../../index.md)
