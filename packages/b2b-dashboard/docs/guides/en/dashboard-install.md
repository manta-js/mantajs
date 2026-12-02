# Install and extend the Dashboard

Install the exact npm version, preserve the application configuration and run the normal Medusa Admin build.

@mantajs/dashboard 1.0.0 · Medusa 2.23.1

## Install the package

Check the exact versions of the Medusa dependencies first. Install the Dashboard archive, run the installer in dry-run mode, and inspect its proposed config edit. Apply the edit and rebuild. Check Settings > Commerce and a company page with Core enabled.

```bash
npm install @mantajs/dashboard@1.0.0
npx b2b-dashboard install
npx b2b-dashboard install --write
npx medusa build
```

## Add routes, widgets and overrides

Existing Medusa Admin widgets and routes use the normal discovery mechanism. A plugin can register a B2B route and a menu entry. To own the Dashboard source in your application, use the eject command and point withB2BDashboard at the copied source. The full reference documents configuration, compatibility limits and rollback.

```bash
npx b2b-dashboard eject
```

## References

- [dashboard](../../index.md)
