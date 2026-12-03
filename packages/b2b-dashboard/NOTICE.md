# Notice

`@mantajs/dashboard` 1.0.2 derives its complete Admin source tree from
`@medusajs/dashboard` 2.23.1 (Copyright (c) 2021 Medusajs), under the MIT license
retained in LICENSE. The official npm source archive, source hashes and explicit
Manta delta are recorded in PROVENANCE/UPSTREAM.json. Upstream compiled assets
are not reused: distribution builds compile this source tree.

The 2.23.1 Enterprise notice limits proprietary materials to the backend
`@medusajs/rbac`, `@medusajs/auth-oidc` and `@medusajs/audit` modules. Admin
integration pages, permission providers, route guards, SSO integration and audit
pages are MIT in this release. They are retained with their native feature and
permission gates. This package neither includes nor licenses the proprietary
backend modules, enables their feature flags, nor validates a commercial
agreement. Backend Enterprise use still requires the appropriate Medusa license.
No Enterprise deployment profile is qualified by this Dashboard distribution.

The native 2.23.1 UI preset theme is consumed from `@medusajs/ui-preset@2.23.1`
with Tailwind CSS 4.3.5. `build/ui-preset.cjs` is a compatibility entry pointing
to that dependency; the obsolete vendored 2.22.5 preset is not shipped.

Manta's changes arrange commerce menus, scoped SDK requests and query caches,
Company buyer panels, optional native extension discovery and Vite selection.
The Draft Order adapter preserves native permission hooks, checks, guards and
route metadata while adapting its requests and cache keys to the selected space.
