# Compatibility

[English guide](index.md) · [Français](../fr/compatibility.md)

Check the versions and services used by your project.

## Versions

Store API migration — Read the customer’s memberships with `GET /store/b2b/me/companies`. For company operations, remove the company segment from Store paths and send the selected ID in `X-Manta-Company-Id`. Include the company ID in your client cache keys and refresh data when switching companies. Keep Admin resource URLs unchanged.

Manta 1.1.0-beta.5 pairs `@mantajs/core` and `@mantajs/dashboard` at 1.1.0-beta.5 with Medusa 2.23.1. Use Node.js 24.x with npm.

```bash
npm ls @mantajs/core @mantajs/dashboard @medusajs/medusa
```

## Reinstall a project from beta 2 onwards

The CLI from beta 2 onwards writes a root `package-lock.json` for your selected application. In registry mode the lock references public npm packages and records their integrity. Commit it with `package.json`. To reinstall, use Node.js 24 and npm 11.21.3 and run `npm ci` from the application root. This replaces `node_modules` and leaves the lockfile unchanged.

<a id="beta-1"></a>
## Apply the fix to an existing beta 1 project

Keep your project and database. On a separate branch, edit the application’s root `package.json`. Merge the following excerpt into the existing overrides, preserving the other entries. This pins the copy of `semver` used by `@rushstack/node-core-library`.

```json
{
  "overrides": {
    "@rushstack/node-core-library": {
      "ajv": "8.20.0",
      "semver": "7.8.6"
    }
  }
}
```

If the project has a v3 lockfile, remove only the stale RushStack semver 7.5.4 entry before asking npm to refresh it. npm 11 can retain that copy even after you add the override.

```sh
node -e "const fs=require('node:fs'),f='package-lock.json',l=JSON.parse(fs.readFileSync(f)),k='node_modules/@rushstack/node-core-library/node_modules/semver';if(l.packages[k]?.version==='7.5.4'){delete l.packages[k];fs.writeFileSync(f,JSON.stringify(l,null,2)+'\n')}"
npm install --package-lock-only
```

Review the changes to `package-lock.json` and check that Core and Dashboard remain at 1.1.0-beta.1. If your project has no lockfile, this resolves the full dependency tree. Review it before continuing.

```sh
npm ci
npm explain semver@7.8.6
npm run build
```

Confirm that `npm explain` lists `@rushstack/node-core-library` for version 7.8.6. Test a company checkout and commit both files. The dependency fix alone requires no database migration.

## Before you start

Install Node.js 24, npm and Git. Choose Docker to run PostgreSQL and Redis locally, or prepare a dedicated PostgreSQL database and Redis instance. For local or external PostgreSQL, set `REDIS_URL` privately in the terminal before starting. The cart uses Redis to coordinate writes. A working catalogue alone does not confirm that the cart can be updated.

<a id="shipping-profile"></a>
## Setup fails with a missing shipping_profile alias

If setup reports `Service with alias "shipping_profile" was not found` during migration, check the absolute path to the project’s `node_modules` directory. Medusa 2.23.1 can stop at the first lowercase `dist` in the path and look for its models in the wrong folder.

For a new installation, choose a different location or project name so the full path contains no `dist`. For example, replace `distribution/my-district` with `projects/shop` and check the parent folders too. Keep any existing project and database intact. Leave the dependencies’ own `dist` folders in place.

## Before updating

Save the lockfile, back up PostgreSQL and rehearse the upgrade on a separate copy. Review existing Admin memberships and outstanding invitations. Revoke links that should no longer grant access. Verify company prices, order history and a test checkout before switching traffic.
