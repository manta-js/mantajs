# Changelog

## 1.1.0-alpha.3 — unpublished candidate

- Draft approval advice remains readable while another operation holds the financial lease. Read advice is informational; confirmation still rechecks authorization and financial writes retain their exclusive lease.
- Company memberships provide Admin and Employee roles; existing memberships default to Admin.
- Cart line additions can use actor-bound intents and the native durable workflow engine. See the [Cart intent contract](cart-line-item-intents.md) for its configuration and replay behavior.
- With Sales Representative installed, native Orders filters and CSV export share the selected portfolio.
- Admin extensions can reuse the [shared native table filter menu](admin-filter-menu.md), retaining their existing Medusa UI4 table state and asynchronous editors.

The [candidate manifest](release-manifest.json) identifies the prepared documentation edition. This changelog does not confirm npm publication or qualification of every installation profile.
