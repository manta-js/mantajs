# Compatibility — Dashboard 1.1.0-beta.9

[Reference](index.md) · [Installation](installation.md) · [Release](release.md)

## Exact target

Medusa **2.25.9** native packages, UI **4.3.16**, React/ReactDOM **19.3.1**, React Router **7.18.5**. The qualification toolchain is Node **24.14.1**, npm **11.21.3**. Keep the host native dependency set aligned; the installer checks its pinned native versions. Node engines declare a minimum, not proof for every admitted runtime.

The Dashboard supplies the interface. Install and register Core in the backend, then run its migrations. Medusa 2.25.9 already includes the native draft order assets.

## Qualification

Use Dashboard and Core 1.1.0-beta.9 together. For Sales Desk, install `@mantajs/sales-proposals` at the same version. Changing native versions or an ejected tree requires a new check of the affected workflows.

Only the compositions recorded against the final archive are qualified. No general promise covers arbitrary third-party plugins, Medusa 2.22/2.23.0, future versions, other platforms or live payment providers.

## Native Admin product creation limitation

An isolated unmodified Medusa 2.25.9 Admin baseline, without Core or Manta Dashboard, reproduced duplicate **Create Product** dialogs marked `aria-hidden`, preventing the tested accessible-role/keyboard creation journey. Pointer interaction may still work; that baseline does not establish that every product creation method fails or qualify a pointer-only workaround. Manta Dashboard corrects the duplicate mounting; the default native Medusa Admin without Manta Dashboard retains this accessibility limitation. The failed native accessible journey remains a failure for this release.

## Native source and licensing scope

All 2,071 files from the official `@medusajs/dashboard@2.25.9` npm source tree form the baseline. The explicit Manta delta and archive/source hashes are listed in `upstream/dashboard.json`. Distribution assets are rebuilt from those sources. The frontend matches the native release, including TanStack Table **9.3.1**, Radix UI **1.8.1**, React Hook Form **7.92.0**, Zod **4.6.7**, Tailwind CSS **4.3.5** and UI preset **2.25.9**. The prebuilt package requires no consumer Tailwind setup.

The 2.25.9 Admin permission/RBAC, SSO and audit integrations are MIT and remain present with native guards and feature checks. The proprietary backend modules `@medusajs/rbac`, `@medusajs/auth-oidc` and `@medusajs/audit` are not included or enabled. Their use requires the appropriate commercial agreement. Retaining those Admin integrations is not qualification of an Enterprise backend or a license grant. Keep [LICENSE](../LICENSE), [NOTICE](../NOTICE.md) and provenance with redistributions.
