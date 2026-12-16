# Place your first company order

[Français](../fr/quickstart.md) · [Installation guide](start.md)

Install Node.js 24, npm and Git. For a local trial, Docker Engine and Compose can start PostgreSQL and Redis for you. If you supply your own PostgreSQL database, dedicate it to this project and set `REDIS_URL` privately before running the creator. Redis is required for the company cart.

Choose a new project directory. With Medusa 2.23.1, avoid lowercase `dist` anywhere in its path, including parent directories.

```sh
npx create-manta-app
```

The command uses the default version on npm. For a local beta 2 candidate, follow the [CLI archive instructions](../../packages/create-manta-app/README.md).

1. Choose **B2B only** for a private portal or **B2B + B2C** for mixed commerce. Select **Manta** or **Forge**, enter the merchant email and choose the database.
2. Open the merchant Dashboard at the address printed in the terminal. Use a separate browser profile for the storefront.
3. Privately open `apps/backend/.starter/demo-credentials.json` in the generated project. Choose a demo buyer with active company access. Sign in, select the company and add an in-stock variant.
4. Check the addresses, contact email, delivery phone number and shipping option. Use the system test payment and submit once. No card is charged.
5. Match the order number, company and total in the company’s order history and the merchant Dashboard.

[Try a shared cart](recipes.md) · [Troubleshooting](compatibility.md) · [Back to the guide](index.md)
