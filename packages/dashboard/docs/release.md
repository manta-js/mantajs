# dashboard 1.1.0-beta.3

Published [`@mantajs/dashboard@1.1.0-beta.3`](https://www.npmjs.com/package/@mantajs/dashboard/v/1.1.0-beta.3) on 17 December 2026. See the [offer targeting and thumbnail changes](beta-3.md).

Target Medusa 2.23.1 with the exact source identity in [release-manifest.json](release-manifest.json). Historical receipt and documentation for 1.0.4 remain in [history](history/release.1.0.4.md) and do not qualify this version. No Cloud deployment, external email delivery, real funds or production readiness is inferred.

Dashboard includes runtime changes to permitted B2B/B2C navigation, the grouping of Core-owned Company settings and Company/Company-group offer targeting. Native feature and permission guards remain effective.

## navigation changes

Settings groups permitted Core and suite pages under B2B above Developer, leaving native General and unrelated extension settings in place. Commerce type and Company access remain Core pages; native Admin without the fork discovers them as extensions. Installed Approvals adds a permission-guarded B2B entry. The fork supplies navigation only; it creates no Company data model or approval policy.
