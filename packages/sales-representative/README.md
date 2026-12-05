# Manta Sales Representative

Company portfolios for Medusa 2.23.1 and Manta Core 1.1.0-sales.0 (the qualified candidate exposing the public sales-scope integration contract). Install in an existing functioning Medusa application; see [installation](docs/installation.md).

An Admin portfolio combines directly assigned companies and companies belonging to assigned Company Groups. Group members are resolved when the query runs. No copied member assignment, event propagation or repair job is required.

Open mode starts B2B lists on **My companies** and allows **All companies**. Existing Admin and B2C behavior remains available. Restricted mode imposes the current portfolio on the server and excludes B2C. Native or application permissions remain in effect; this plugin does not add roles or require Enterprise RBAC.

Current visibility, historical sales attribution and follow-up responsibility are separate. Reassigning a company transfers visibility over its history without rewriting the representatives associated with past sales. Validated B2B orders without a recorded attribution also remain in reporting: historical attribution is unknown, while current activity follows the live portfolio. They are read from native orders without creating facts. Reports show current-portfolio activity or historical attribution; shared association totals are non-additive across representatives and currencies remain separate.

For a local candidate, set CORE_ARCHIVE and SALES_ARCHIVE to the exact compatible archives from the qualification receipt, then run `npm install --strict-peer-deps "$CORE_ARCHIVE" "$SALES_ARCHIVE"` in an existing Medusa app. Register `{ resolve: "@mantajs/sales-representative", options: {} }` alongside Core in `plugins`, run `npx medusa db:migrate`, rebuild and start the app. No native patch is required. The tested toolchain is Node 24.14.1/npm 11.21.3; this candidate is not asserted published. Continue with the [offline reference](docs/index.md) and [acceptance recipe](docs/use-cases.md).
