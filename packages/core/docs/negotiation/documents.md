# Published offer documents

Documents is optional. The negotiation engine and its two facades work without installing it. This integration supports application-owned providers/templates with Documents0.2. Legacy0.1 generation remains a compatibility path; its earlier receipts do not qualify the new asynchronous path. See [compatibility](compatibility.md) for the exact current archives and executed scenarios.

## Frozen publication

Exports use `published_snapshot` and an actual recorded `published` history revision. A newer private working draft does not replace that source. Current mutable Company details, working prices, internal notes and merchant metadata are excluded. Contact, delivery address and public conditions come from the frozen snapshot. A quotation request without a merchant publication is not an offer document. The facade does not reconstruct historical data from the current Cart or Order.

Medusa amounts are already currency units: never divide them by100. Currency totals use currency precision; fractional unit prices such as0.001 remain precise. The projection does not recalculate taxes, discounts or totals. Missing or invalid publication evidence fails closed.

## Native module configuration

The consuming application installs its chosen rendering libraries and registers trusted PDF/XLSX providers on Documents. It supplies its own PDF templates; Documents ships none. Configure the business profile map through the negotiation module's native options so it works in CLI scripts, HTTP handlers and workflows without an app-global loader:

```ts
modules: [{
  resolve:'@mantajs/core/modules/b2b-proposition-management',
  key:'b2b_proposition_management',
  options:{document_profiles:{
    'pdf:en':{provider_id:'my-offer-pdf',templateRef:'published-offer-v2',version:2},
    'xlsx:en':{provider_id:'my-offer-xlsx',version:2},
  }},
}],
```

Core already discovers this module. This entry configures the same native module identity; it must not create another instance. Verify the resolved options on the exact consumer after migration. Do not retain the old standalone engine plugin. Profiles support `pdf`/`xlsx` and `en`/`fr`. Each profile's provider must be present in Documents. Missing profiles hide unsupported generation choices. An omitted request `template_version` uses the configured profile version; an explicit mismatched version is refused. Existing ready files keep their original version and bytes.

Profiles may provide `buildInput(projection)` to materialize an immutable manifest and return a small source reference. Without it, the facade sends the projected data and optional templateRef. Documents enforces its JSON limit; large offers should use a manifest/source adapter. Do not place expensive rendering in buildInput or reference mutable source data.

The compatibility container registration `manta_offer_document_profiles` is still understood, but native module options are the standard integration path. New Documents0.2 callers must not invoke `setupPublishedOfferDocumentTemplates`: that helper belongs to the older stored-template0.1 path.

## Generation and tracking

```ts
import {generatePublishedOfferDocument} from '@mantajs/core/negotiation';
const document = await generatePublishedOfferDocument(container, {
  company_id:'company_authorized_by_caller',
  proposition_id:'proposition_authorized_by_caller',
  format:'pdf',locale:'en',
});
// document.document_id identifies the queued job. Follow it until ready.
```

The backend API is privileged: its caller authorizes the source. The HTTP facade does this before resolving document data. The result is always private, owned by `company:<id>` and bound to the proposition/publication revision. Idempotency includes that revision, format, locale, effective template version and provider registration. Changing a private draft does not alter a previously published file. No email is sent automatically.

Admin routes: `GET/POST /admin/b2b/companies/:company_id/propositions/:proposition_id/documents` and `GET .../documents/:document_id/download`. POST returns202 while pending; an already-ready replay returns201. Body fields cannot choose a different owner, source payload or provider. The Admin component follows pending states and enables download only when ready.

## Customer access

Store has authorized list/download routes only. Each request rechecks current Company membership, proposition visibility, private ownership, recorded publication revision and published-offer document kind. A different kind of document at the same source is excluded from paginated offer lists/counts and cannot be downloaded through this facade. A revoked buyer or another Company is refused before File access.

The new path lists asynchronous0.2 jobs; previous0.1 document IDs remain downloadable through the legacy fallback with the same source checks. The global merchant Documents library has a separate paginated legacy view. Applications upgrading their own customer history UI must account for these two record generations; no generic customer library is installed by Documents.

Downloads return an authenticated stream, not a raw permanent storage URL. Private File storage must be verified outside public/static roots. S3 and signed URLs are not requirements. Generic Documents merchant permissions and optional native RBAC are separate from this Company-specific facade.

## Workflow boundary

Use the facade in trusted backend code or its existing source-authorized workflow. Do not expose its owner/source inputs through a generic workflow runner. The suite blocks generic HTTP execution/completion of privileged generation workflows, including encoded/case variants. Unrelated custom workflows remain available; their authors must establish their own authorization.
