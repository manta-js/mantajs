# Department carts, shared company orders

This example adds an independent `demo_departments` module. Core receives no department field, role table or policy registry. A department belongs to one Company; its membership references the real Core Buyer, not a globally active Customer role. Department cart attribution links to the immutable Core CartContext. CompanyGroups remain commercial audiences and are not used as department permissions.

Copy `src` into a Medusa application using Core 0.2.0 and its documented compatibility patch. Register the module in the application's existing `medusa-config.ts`:

```ts
modules: [{ resolve: "./src/modules/departments" }];
```

Merge the example's middleware entries into the application's `src/api/middlewares.ts`. Retain the other middleware entries. Generate and review this consumer's module migration, then migrate the synthetic integrating application:

```sh
npx medusa db:generate demo_departments
npx medusa db:migrate
```

No migration is silently applied by importing this example. Its DML definitions and read-only links are consumer source to adapt and version. Initialize a department through the module's privileged CRUD service and assign existing active Buyer IDs from the same Company. The example does not supply a merchant department-management UI.

New routes:

- `GET /store/department-b2b/companies/:company_id/departments/:department_id/carts`
- `POST /store/department-b2b/companies/:company_id/departments/:department_id/carts` with `{region_id, sales_channel_id, address_id?}`

Creation authenticates the actual Customer, checks Company and department membership, checks the publishable key's sales channel, copies company addresses and uses native `createCartWorkflow`. Its persisted wrapper attaches a DepartmentCart only after Core has attached CartContext; compensation removes the extension binding if necessary. No customer-supplied Company, Customer or price becomes authoritative. The Company still owns the Cart commercially.

The new list selects department cart IDs and intersects them with Core Company attribution **before** native pagination/count. Existing Core detail/mutation/payment/completion routes remain in use, with an additional guard checking the department attached to that cart on every access. The original shared cart list and unscoped cart creation are both refused. This prevents bypassing the department route to create or enumerate an unassigned shared cart. Legacy carts need an explicit department backfill before use; no department is guessed from their creator.

Order history remains company-wide through the ordinary Core Order routes. This is deliberate: cart access and order-history access are separate choices. Personal native commerce and merchant Admin are unchanged. Install this example alone rather than stacking it with private-cart rules without designing their combination. Any additional business endpoint must use the same department check.

The small test suite exercises department authorization decisions and selection filters. It does not certify module migration, HTTP endpoints, concurrency or provider behavior. Generate/typecheck/migrate the copied consumer and run its native checkout and bypass tests before deployment. No Dept fields or migrations are added to the Core package by this example.
