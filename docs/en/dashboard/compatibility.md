---
title: "Dashboard compatibility"
lang: "en"
publicURL: "https://mantajs.com/docs/dashboard/compatibility/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/dashboard/compatibility.md"
---

# Dashboard compatibility

Source: https://mantajs.com/docs/dashboard/compatibility/

Before installing or upgrading Dashboard, choose the version matching your Medusa application and optional Core installation. Check the version matrix and accessibility note below. If you copied Dashboard’s sources with eject, review and update that copy yourself.

<a id="versions"></a>
## Versions

| Component | Version |
| --- | --- |
| @mantajs/dashboard | 1.0.4 |
| Medusa | 2.23.1 |

See [version compatibility](../compatibility.md) for the Core, Dashboard and Medusa versions to use together.

In the default native Medusa 2.23.1 Admin, Create Product can mount duplicate dialogs marked `aria-hidden`, which affects access through assistive technologies. Pointer-based creation and editing remain possible. Manta Dashboard corrects the duplicate mounting.

<a id="admin-source"></a>
## Ejected copies

An ejected copy belongs to your application and no longer receives package updates.
