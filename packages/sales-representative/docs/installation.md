# Installation

Start with a working Medusa 2.23.1 application using a compatible Manta Core exposing the sales-scope integration contract. This plugin's initial candidate targets Core 1.1.0-sales.0 with that contract; the qualification receipt identifies the exact archives.

Install the qualified `@mantajs/sales-representative` archive or published version alongside Core and add `{ resolve: "@mantajs/sales-representative", options: {} }` to the application's `plugins` array. Apply migrations with the normal Medusa migration command, rebuild the Admin and restart the application.

Sign in as an ordinary unrestricted Admin. In Sales representatives, choose existing Admin users and their open or restricted mode; assign companies, Company Groups or both. Multiple assignment is the default. Switching to exclusive assignment fails when effective assignments conflict; no existing assignment is deleted automatically.

First validate Core plus Sales Representative alone. Quotation and Sales Proposals are optional additions: install their compatible archives, their shared negotiation engine and Documents, apply their migrations and rebuild. Their Company scope, columns, documents and conversion paths are part of the integrated qualification rather than assumed from package discovery.

A portfolio does not create an Admin account. Use Medusa's native user mechanism. Existing unprofiled Admin users remain unrestricted. A restricted user's profile cannot be deleted or disabled by that same user to regain unrestricted access.

For isolated archive qualification, set CORE_ARCHIVE and SALES_ARCHIVE to the compatible absolute local archive paths recorded in the receipt. Run these commands from the existing Medusa application's root:

```sh
npm install --strict-peer-deps "$CORE_ARCHIVE" "$SALES_ARCHIVE"
npx medusa db:migrate
npm run build
npm run start
```

Do not use `--legacy-peer-deps` to hide incompatibilities. The tested toolchain is Node 24.14.1/npm 11.21.3; see [compatibility](compatibility.md). No native Medusa file patch or postinstall rewrite is required. Add the plugin to `plugins` in `medusa-config.ts` alongside Core before migrating. Options are empty; default profile mode on creation is open/active and default global assignment mode is multiple. The first boot does not profile all existing Admins automatically. There is no separate worker credential or scheduled synchronization job to configure.

Upgrade and removal require the backup/account precautions in [operations](operations.md). Public npm instructions apply only once the release version is actually published and verified; candidate archive paths are local qualification inputs, not public download URLs.
