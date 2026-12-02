# Manta Dashboard 1.0.0 — release and distribution

[Reference](index.md) · [Compatibility](compatibility.md) · [Installation](installation.md)

## Status and changes

**Distribution candidate1.0.0**, targeting exactly Medusa2.23.1/UI4.3.1. The final archive receipt determines qualification; this page does not announce a registry publication, a public repository or a deployed documentation URL.

This edition aligns the public documentation and installation examples with Dashboard1.0.0 and optional Core1.0.0. It removes known fallback secrets from the complete configuration example and separates current contracts from earlier experimental records. Navigation is an optional shell around Core’s registered pages and native discovery; server authority is unchanged.

This edition changes the package version from 0.3.0 to 1.0.0 and aligns current documentation; its business runtime is reused with explicitly normalized package-name references. The installer helper import and Vite optimizer owner now use @mantajs/dashboard; these naming changes have their own tests. The release receipt distinguishes raw differences, normalized identity and current checks. This version change adds no backend migration or new runtime feature.

## Upgrade and removal

Keep the existing host config, lockfile, backup and any ejected changes. Restore a disposable copy, align native versions and install the exact npm package version. Review the installer dry-run before applying a change; do not overwrite a backup containing later host edits. Rebuild and replay login, widget/route discovery, Company pages, both commerce modes and direct routes. Preserve native notices and the ejection inventory.

The package does not migrate backend data. Core and other installed plugins own their migrations, rights and recovery contracts. Removal restores the intended host configuration and rebuilds the Admin; it does not reverse a payment, order, stock operation or Company assignment. See [operations](operations.md).

## License and support

The community code and local changes are MIT with [LICENSE](../LICENSE), [NOTICE](../NOTICE.md) and upstream exclusions retained. The npm distribution name is `@mantajs/dashboard`; its metadata selects registry.npmjs.org and the latest tag. Keep the exact version and npm integrity in the application lockfile.

A bug report should include package/host versions, archive checksum, synthetic steps, expected/observed behavior and redacted logs/screenshots. Do not publish tokens, customer data or secrets. No SLA or invented public support endpoint is promised.

The [historical release record](release-history.md) remains available for earlier bytes only.
