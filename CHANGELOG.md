# Changelog

## Unreleased — Company Bank payment preparation

Company checkout now prepares trusted provider data inside its authorized workflow, before native payment effects. The optional Manta Bank adapter signs the persisted receiving-instructions snapshot for the verified cart and collection, including shared Company carts. Server data overrides conflicting client data. Personal Bank checkout and existing order settlement keep their native paths. This source change does not publish an npm release.

## TypeScript source-only checkout

Hand-written Dashboard tooling, configuration, tests and remaining source tooling use strict TypeScript. Generated Admin snapshots, runtime CLI/configuration JavaScript and compiler declarations are reconstructed during the build and are not tracked in Git. Documentation is available as Markdown. Documents is maintained separately as medusa-plugin-documents. Existing published npm versions are unchanged; no npm publication or website deployment accompanies this commit.

## Source distribution cleanup

Public source is limited to Core, Dashboard, Quotation, Sales Proposals and Documents. Applications, examples, internal generators and qualification tooling are maintained privately. Product runtime versions are unchanged; no npm release accompanies this cleanup. Public builds compile checked-in sources without internal generation steps.

## Published versions

Core1.0.5 and Dashboard1.0.4 reconcile the commercial negotiation engine and audited fixes. Quotation1.0.0 and SalesProposals1.0.0 remain compatible. Documents is not published.
