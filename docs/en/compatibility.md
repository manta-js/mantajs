# Compatibility

[English guide](index.md) · [Français](../fr/compatibility.md)

Check the versions and services used by your project.

## Versions

Manta 1.1.0-beta.1 pairs `@mantajs/core` and `@mantajs/dashboard` at 1.1.0-beta.1 with Medusa 2.23.1. Use Node.js 24.x with npm.

```bash
npm ls @mantajs/core @mantajs/dashboard @medusajs/medusa
```

## Before you start

Install Node.js 24, npm and Git. Choose Docker to run PostgreSQL and Redis locally, or prepare a dedicated PostgreSQL database and Redis instance. For local or external PostgreSQL, set `REDIS_URL` privately in the terminal before starting. The cart uses Redis to coordinate writes. A working catalogue alone does not confirm that the cart can be updated.

<a id="shipping-profile"></a>
## Setup fails with a missing shipping_profile alias

If setup reports `Service with alias "shipping_profile" was not found` during migration, check the absolute path to the project’s `node_modules` directory. Medusa 2.23.1 can stop at the first lowercase `dist` in the path and look for its models in the wrong folder.

For a new installation, choose a different location or project name so the full path contains no `dist`. For example, replace `distribution/my-district` with `projects/shop` and check the parent folders too. Keep any existing project and database intact. Leave the dependencies’ own `dist` folders in place.

## Before updating

Save the lockfile, back up PostgreSQL and rehearse the upgrade on a separate copy. Review existing Admin memberships and outstanding invitations. Revoke links that should no longer grant access. Verify company prices, order history and a test checkout before switching traffic.
