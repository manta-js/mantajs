# Sales Desk and company context · 1.1.0-beta.7

Sales Desk groups merchant proposals, quote requests and requests for help with a cart. Each view follows your store settings. Core and Dashboard remain the default. To include Sales Desk, run `npx create-manta-app@1.1.0-beta.7 my-store --composition sales-desk`.

**Breaking change · Store API**

Read the customer’s memberships with `GET /store/b2b/me/companies`. For company operations, remove the company segment from Store paths and send the selected ID in `X-Manta-Company-Id`. Include the company ID in your client cache keys and refresh data when switching companies. Keep Admin resource URLs unchanged.

Use matching 1.1.0-beta.7 packages on Medusa 2.25.1. Back up your database, run Medusa migrations and rebuild the dashboard and storefront before switching traffic. Test a company change with a customer who belongs to two companies.

## Find a draft, cart or proposal

In the B2B workspace, expand **Sales** without leaving the current page. Choose **Drafts** to resume a draft or **Carts** to inspect a buyer’s cart. Select **Orders** directly to see placed orders.

With Sales Desk installed, open **Sales** and choose **Proposals**, **Quote requests** or **Assistance**. Clear the **Purpose** filter to see all records. Disabling an option under **Settings → Sales Desk** removes its shortcut and keeps earlier records accessible.

## Choose an Admin language

Open your profile and select one of Medusa’s 35 languages and regional variants. Core, Dashboard and Sales Desk follow your profile. This setting does not translate your storefront or product data. Some translations are machine-assisted. Please include the language, screen and suggested wording when reporting an issue.
