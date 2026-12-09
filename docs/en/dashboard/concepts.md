---
title: "Dashboard concepts"
lang: "en"
publicURL: "https://mantajs.com/docs/dashboard/concepts/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/dashboard/concepts.md"
---

# Dashboard concepts

Source: https://mantajs.com/docs/dashboard/concepts/

Understand where Dashboard fits before configuring the merchant Admin. The withB2BDashboard helper is a configuration function that tells Medusa to build Manta Dashboard instead of @medusajs/dashboard, while preserving your admin options. Backend plugins such as Core keep their own configuration and access rules.

<a id="a-fork-of-the-medusa-admin"></a>
## A fork of the Medusa Admin

Manta Dashboard uses the official Medusa Admin sources and adds B2B and mixed navigation. See the [compatibility matrix](../compatibility.md) for the supported Medusa version.

<a id="a-replacement-not-a-plugin"></a>
## Admin configuration

Configure Dashboard with `withB2BDashboard` in the `admin` property of your Medusa configuration. This helper selects Manta Dashboard when Medusa builds the Admin. Core and your other backend plugins stay in the `plugins` array.

<a id="your-extensions-keep-working"></a>
## Your extensions keep working

Widgets, routes and settings pages in `src/admin` work as they do in the native Medusa Admin. Admin screens added by installed plugins are also loaded.

<a id="core-and-dashboard"></a>
## Core and Dashboard

| Aspect | Core | Dashboard |
| --- | --- | --- |
| Nature | Medusa plugin | Admin interface |
| Data | Tables and migrations | None |
| API routes | `/store/b2b`, `/admin/b2b` | None |
| B2B pages | Provides them | Arranges them in the menu |

<a id="navigation-is-not-permission"></a>
## Navigation is not permission

Dashboard preserves native authentication, permission checks and feature guards. The backend remains responsible for authorising each request.

Enterprise features still require their Medusa backend modules and licences. See the [support scope](../compatibility.md#support).
