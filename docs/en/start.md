# Create your Manta application

[English guide](index.md) · [Français](../fr/start.md)

Run one command, then let the interactive assistant prepare your application.

[Sales Proposal](https://mantajs.com/docs/plugins/sales-proposals/) covers merchant offers, quote requests and cart assistance. [Approvals](https://mantajs.com/docs/plugins/approvals/) lets company admins set purchase rules. Both plugins and Stripe test support are preselected. Use `--composition core --no-stripe` for Core and Dashboard alone.

## Before you start

Install Node.js 24, npm and Git. Choose Docker to run PostgreSQL and Redis locally, or prepare a dedicated PostgreSQL database and Redis instance. For local or external PostgreSQL, set `REDIS_URL` privately in the terminal before starting. The cart uses Redis to coordinate writes. A working catalogue alone does not confirm that the cart can be updated.

With Medusa 2.25.9, avoid the lowercase sequence `dist` in the project name and any parent folder. For example, `distribution` and `my-district` can cause setup to fail. [Troubleshoot the shipping_profile error](compatibility.md#shipping-profile)

## Start the assistant

```bash
npx create-manta-app
```

To pin this release, run `npx create-manta-app@1.1.0-beta.9.1`. See [CLI options](../../packages/create-manta-app/README.md).

The assistant asks for your project name, commerce mode and storefront, then the merchant account and database. Use ↑/↓ and Enter for each menu.

| Choice | Options |
| --- | --- |
| Commerce | B2B only, or B2B + B2C. |
| Storefront | No storefront; Manta, the fashion theme; or Forge, the industrial theme. |

<a id="questions"></a>
## The questions, in order

1. Enter a new project name, such as `my-manta`. Select **B2B + B2C** to compare personal and company shopping, or **B2B only** for company purchases.
2. Select **Manta** or **Forge** with the arrow keys and press Enter. Without a storefront you can still explore the Dashboard, but the next exercise needs a connected shop.
3. Enter your merchant email and choose the database you prepared. The creator installs Core and Dashboard in the Medusa application.

## Let Manta prepare the application

The normal assistant creates the project, installs dependencies, prepares the selected database and starts the application. Follow the merchant access and addresses printed in your terminal. The access is also recorded privately in `apps/backend/.starter/admin-access.json`: accept the native invitation to choose your password for a new account, or sign in normally if that merchant account already exists. The storefront is normally at http://localhost:8000 and the Admin at http://localhost:9000/app.

The generated README explains your own project. For a later restart, run the following command from its directory.

```bash
npm run dev
```

<a id="first-order"></a>
## Place your first company order

1. Open `apps/backend/.starter/demo-credentials.json` privately. Choose a demo buyer with available credentials and an active company membership. Use a separate browser profile for the storefront.
2. Sign in at `http://localhost:8000`, select the company and check its name before choosing a variant in stock. Add it to the cart.
3. Check the addresses, enter a contact email and delivery phone number, then select shipping. Check the total and use the system test payment. No card is charged.
4. Place the order once. Compare its number, company and total in the company’s order history and the merchant Dashboard.

[Try the same purchase with a colleague](recipes.md)

<a id="agents"></a>
## Connect Manta and Medusa documentation

From the generated project, choose Codex, Claude Code or Cursor. The configurator selects both Manta and Medusa documentation MCPs and preserves existing connections. Replace `codex` with `claude` or `cursor` for your client.

```bash
npm run docs:connect -- --client codex
```

Open the project in your client. Review its trust settings, check both connections and request a source from each documentation server.

## Already using Medusa?

The creator sets up a new application. Keep your existing project intact and compare its configuration with the generated backend in a separate directory.
