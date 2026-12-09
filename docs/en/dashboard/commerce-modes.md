---
title: "Commerce modes"
lang: "en"
publicURL: "https://mantajs.com/docs/dashboard/commerce-modes/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/dashboard/commerce-modes.md"
---

# Commerce modes

Source: https://mantajs.com/docs/dashboard/commerce-modes/

Choose who can shop: company purchasing only, or both personal and company purchasing. Set the mode in Settings → Commerce. Core enforces this policy on the Store API immediately; the Admin menus follow the setting. Company purchases still require an active Buyer membership.

<a id="the-setting"></a>
## The setting

In **Settings → Commerce**, choose **B2C and B2B** (`mixed`) or **B2B only** (`b2b_only`). Core persists the setting through `/admin/b2b/settings/commerce`; it controls Store access and Admin navigation. In `b2b_only`, the native public catalog and personal checkout are closed even for signed-in Customers. Purchases use Company routes with their existing authorization. Sign-in, Customer registration, company admission, invitations and region selection remain available under their own authentication.

A new installation defaults to **B2C and B2B** (`mixed`).

| Mode | Menu |
| --- | --- |
| `mixed` | Shared catalogue, then B2C and B2B sections. B2B **Orders** contains **Draft Orders**; **Companies** includes **Buyers** and **Company groups**; **Promotions** contains **Campaigns**, alongside **Price Lists**, when Core registers these pages. |
| `b2b_only` | The shared catalogue, then the B2B entries. B2C pages for orders, draft orders, customers, price lists and promotions redirect to their B2B page; customer groups redirect to company groups. |

> The mode is read from the database on each request. Company permissions remain mandatory. Public assets hosted outside the Store API remain public; this setting does not protect image storage.

<a id="when-the-setting-can-t-be-read"></a>
## When the setting can’t be read

| Situation | Dashboard shows |
| --- | --- |
| Core isn’t installed | Medusa’s usual menu. |
| The user can’t read the setting | The mixed menu. The server still decides what they can do. |

<a id="where-b2b-pages-come-from"></a>
## Where B2B pages come from

Core supplies company management pages and B2B purchasing pages. Other installed plugins can add their own pages. Dashboard places them in the appropriate section of the menu.

Core supplies the same registered business routes in both Admin shells. The default native Admin exposes its own Core menu entries. Dashboard groups these entries and keeps business breadcrumbs attached to the current resource; changing navigation grants no access.

[Add a page to the B2B section](customization.md#add-a-page-to-the-b2b-section)

<a id="search"></a>
## Search

In the B2B section, global search uses `/admin/b2b/search`. In the B2C section, it uses Medusa’s usual search.

Search Companies from the **Companies** list. Core provides its private index and native migration/startup initialise it automatically in the default Search configuration. The B2B global search scopes native records; it does not add a Company entity. See the [package search reference](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/segmentation.md).
