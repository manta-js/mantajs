---
title: "Core compatibility"
lang: "en"
publicURL: "https://mantajs.com/docs/core/compatibility/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/core/compatibility.md"
---

# Core compatibility

Source: https://mantajs.com/docs/core/compatibility/

Before installing or upgrading Core, check which Medusa and Dashboard versions work with it. Use the version matrix below, review the native Admin accessibility limitation, then return to the installation guide with the selected versions.

<a id="versions"></a>
## Versions

| Component | Version |
| --- | --- |
| @mantajs/core | 1.0.5 |
| Medusa | 2.23.1 |

See [version compatibility](../compatibility.md) for the Core, Dashboard and Medusa versions to use together.

In the default native Medusa 2.23.1 Admin, Create Product can mount duplicate dialogs marked `aria-hidden`, which affects access through assistive technologies. Pointer-based creation and editing remain possible. Manta Dashboard corrects the duplicate mounting.

<a id="versioned-reference"></a>
## Detailed versioned contract

Use this bilingual guide to choose an integration path and follow the examples. For every field, public export and limit, open the English reference matching your installed version: [Core 1.0.5 publication identity](https://mantajs.com/releases/core/1.0.5/r2/distribution.json) · [Complete versioned reference](https://mantajs.com/releases/core/1.0.5/r2/docs/index.md). Preserve access checks when calling Medusa workflows.
