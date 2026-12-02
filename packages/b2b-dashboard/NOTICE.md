# Notice

`@mantajs/dashboard` is a community fork of the MIT-licensed part of
`@medusajs/dashboard` 2.22.5 (Copyright (c) 2021 Medusajs). The upstream MIT
notice is kept in [LICENSE](LICENSE).

## What was taken

- `src/`: the `src/` directory of the npm package
  `@medusajs/dashboard@2.22.5`, without the Enterprise Edition materials listed
  below. Every copied file and its hash is listed in
  [PROVENANCE/UPSTREAM.json](PROVENANCE/UPSTREAM.json). The upstream `dist/`
  was not used.
- `build/ui-preset.cjs`: the Tailwind preset embedded in
  `@medusajs/admin-bundler@2.22.5` (`@medusajs/ui-preset`, MIT, and
  `tailwindcss-animate`, MIT). It compiles the stylesheet of the package and of
  an ejected copy.

Files changed after the copy are visible in the Git history of this package.

## What was not taken

Medusa's `ENTERPRISE-LICENSE.md` (tag v2.22.5) places parts of the admin
dashboard under the Medusa Enterprise license. They are not MIT, are not in
this package, and no generated, compiled or bundled form of them is included:

- `routes/policies/`, `routes/roles/`, `routes/no-permissions/`
- `routes/users/user-detail/components/user-role-section/`
- `hooks/api/rbac-policies.tsx`, `hooks/api/rbac-roles.tsx`
- `hooks/use-require-rbac-feature.tsx`, `hooks/use-resource-permissions.tsx`
- `components/authentication/route-permission-guard/`
- `components/common/permission-guard/`, `components/common/role-guard/`,
  `components/common/required-permissions-section/`
- `dashboard-app/routes/wrap-route-loaders.ts`
- `lib/permissions/`
- `providers/permissions-provider/`
- `routes/login/components/sso-login.tsx`

`scripts/license-scope.mjs` checks the sources, the packed archive and every
ejected copy against this list, the hashes of the excluded files and the
Enterprise symbol names.

## Consequences

- No role, policy or permission screen. Access control stays on the Medusa
  server; the dashboard shows the server's refusals.
- When the server has the RBAC module installed, the dashboard refuses to run
  and says so. Use `@medusajs/dashboard` under a Medusa Enterprise agreement in
  that case.
- The login page offers email and password. Admin single sign-on is an
  Enterprise feature; when SSO providers are configured, the page says they are
  not supported.
- The public `hooks` and `lib` entries do not export the Enterprise permission
  APIs of upstream.

This package makes no claim of compatibility with Medusa Enterprise and does
not rebuild any of its APIs.
