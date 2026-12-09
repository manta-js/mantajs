---
title: "Personnaliser Dashboard"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/dashboard/customization/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/dashboard/customization.md"
---

# Personnaliser Dashboard

Source: https://mantajs.com/fr/docs/dashboard/customization/

Ajoutez un widget ou une page pour votre équipe marchande avec les extensions Admin natives Medusa dans src/admin. Suivez les exemples ci-dessous pour ces changements. Pour modifier Dashboard lui-même, la commande eject copie ses sources dans votre application ; vous devenez responsable de cette copie.

<a id="add-a-widget"></a>
## Ajouter un widget

Un widget est un composant d’interface affiché à un emplacement prévu dans l’Admin. Cet exemple en ajoute un dans la zone native order.details.after d’une page de détail de commande.

src/admin/widgets/order-note.tsx

```tsx
// src/admin/widgets/order-note.tsx
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Heading, Text } from "@medusajs/ui"
import { DetailWidgetProps, AdminOrder } from "@medusajs/framework/types"

const OrderNote = ({ data }: DetailWidgetProps<AdminOrder>) => (
  <Container>
    <Heading level="h2">Note</Heading>
    <Text size="small">Order {data.display_id}</Text>
  </Container>
)

export const config = defineWidgetConfig({ zone: "order.details.after" })
export default OrderNote
```

<a id="add-a-page-to-the-b2b-section"></a>
## Ajouter une page à la section B2B

Créez une route d’interface sous `src/admin/routes/b2b/` et donnez-lui un `label` dans `defineRouteConfig`. Avec Core installé, elle apparaît dans la section B2B de l’Admin natif et de Manta Dashboard.

src/admin/routes/b2b/reports/page.tsx

```tsx
// src/admin/routes/b2b/reports/page.tsx
import { defineRouteConfig } from "@medusajs/admin-sdk"
import { DocumentText } from "@medusajs/icons"
import { Container, Heading } from "@medusajs/ui"

const Reports = () => (
  <Container>
    <Heading>Reports</Heading>
  </Container>
)

export const config = defineRouteConfig({ label: "Reports", icon: DocumentText })
export default Reports
```

> Les contrôles de permissions natifs s’appliquent aussi à la navigation. Configurez les accès dans Medusa ; le backend autorise toujours chaque requête.

<a id="copy-the-source-eject"></a>
## Copier les sources (eject)

Pour modifier Dashboard en profondeur, copiez ses sources dans votre projet :

```bash
npx b2b-dashboard eject        # copies the source into ./b2b-dashboard
```

Modifiez l’appel `withB2BDashboard` existant comme ci-dessous, puis lancez `npx medusa build`.

medusa-config.ts

```ts
// medusa-config.ts — preserve the existing Admin options.
import { withB2BDashboard } from "@mantajs/dashboard/config"

// Inside defineConfig({ ... }):
admin: withB2BDashboard({
  // Keep your existing Admin options here.
}, { ejected: "./b2b-dashboard" }),
```

- La copie contient `src/`, les licences et `EJECTED.json` (chaque fichier avec son empreinte).
- La commande n’écrase jamais un dossier existant et n’écrit jamais dans `src/admin`.
- Le build compile ensuite `./b2b-dashboard/src`. Exemple : modifiez un libellé dans `./b2b-dashboard/src/i18n/translations/en.json` et reconstruisez.
- Une copie éjectée ne reçoit plus de mises à jour : elle vous appartient.

<a id="cli"></a>
## Commandes de Dashboard (facultatif)

Ces commandes sont incluses dans le package Dashboard. Elles sont distinctes du CLI de création de projet Manta à venir. Le guide d’installation utilise directement le helper de configuration.

| Commande | Rôle |
| --- | --- |
| `npx b2b-dashboard install [--write] [--ejected dir]` | Afficher la modification de configuration ; `--write` l’applique. |
| `npx b2b-dashboard eject [--out dir]` | Copier les sources (par défaut : `./b2b-dashboard`). |
| `npx b2b-dashboard inventory [--ejected dir]` | Comparer les versions attendues et installées, et signaler les blocages. |
| `npx b2b-dashboard scan [dir\|archive.tgz]` | Vérifier le périmètre des licences d’un dossier ou d’une archive (par défaut : racine du package). |

Chaque commande affiche un rapport JSON et se termine avec un code non nul en cas de blocage. Aucune ne touche à la base de données.
