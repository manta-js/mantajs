# Core overview

Learn how companies, buyers, groups and commerce contexts fit together.

@mantajs/core 1.0.0 · Medusa 2.23.1

## Company, Customer, Buyer

A Company is a purchasing account. A Customer is an individual. A Buyer links a Customer to a Company and determines their access to that company’s resources. A Company Group groups companies for commercial conditions.

![Companies in the native Medusa Admin](../../images/companies.png)

## Personal and company purchases

Personal shopping uses Medusa’s Store APIs. Company shopping starts in a company-scoped Store route. Keep the company context per cart and per browser tab. The server checks membership and carries the attribution into the order.

## Install Core

Install Core from npm with the exact native Medusa dependency versions declared by the package. This distribution candidate targets Medusa2.23.1; qualification belongs to its final archive receipt. Register @mantajs/core in the existing Medusa plugin list, review the patch requirements for that build, then run migrations on a test database.
After reviewing the release’s compatibility and patch instructions, install from npm with npm install @mantajs/core@1.0.0. Register the plugin as shown below, then run npx medusa db:migrate.

```ts
plugins: [{ resolve: "@mantajs/core", options: {} }]
```

## References

- [installation](../../installation.md)
- [data](../../data.md)
- [compatibility](../../compatibility.md)


Screenshots on this page show the earlier Medusa2.23.0 edition with synthetic data. They illustrate the journey and do not qualify the current archive.
