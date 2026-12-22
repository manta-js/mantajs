import { createMedusaContainer } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import assert from "node:assert/strict";
import test from "node:test";
import {
  projectPublishedOfferDocument,
  type OfferDocumentData,
  type PublishedOfferDocumentProjection,
} from "../../src/negotiation/lib/document-integration";
import type { MedusaContainer } from "@medusajs/framework/types";
import { documentsPackageLoader } from "../../src/negotiation/lib/document-package";
type OfferWorkflowRequest = Omit<PublishedOfferDocumentProjection, "publication_revision">;
interface OfferJobRequest {
  owner_scope: string;
  source_ref: string;
  source_revision: string;
  provider_id: string;
  format: "pdf" | "xlsx";
  filename: string;
  access: "private";
  input: {
    templateRef: string | null;
    locale: "en" | "fr";
    data: OfferDocumentData;
    document_kind: "published-offer";
    templateVersion: number;
  };
  idempotency_key: string;
}
function source() {
  const snapshot = {
    currency_code: "eur",
    subtotal: "0.1",
    total: "0.1",
    tax_total: 0,
    discount_total: 0,
    shipping_total: 0,
    email: "buyer@example.test",
    billing_address: {
      company: "Archived Company",
      first_name: "Synthetic",
      last_name: "Buyer",
      address_1: "1 Synthetic Street",
      city: "Paris",
      postal_code: "75001",
      country_code: "fr",
    },
    items: [
      {
        title: "Synthetic sample",
        variant_sku: "SKU-1",
        quantity: 100,
        unit_price: "0.001",
        total: "0.1",
      },
    ],
    public_notes: "Public delivery conditions",
  };
  return {
    id: "prop_1",
    company_id: "company_1",
    origin: "merchant",
    status: "draft",
    revision: 9,
    published_snapshot: snapshot,
    history: [
      {
        action: "published",
        revision: 3,
        created_at: "2026-11-01T12:00:00Z",
        snapshot,
      },
    ],
    internal_note: "DO NOT SHARE",
    metadata: { merchant_note: "PRIVATE NOTE" },
  };
}
test("document projection uses the latest publication rather than the newer private draft", () => {
  const projected = projectPublishedOfferDocument(source(), {
    locale: "en",
    format: "pdf",
  });
  assert.equal(projected.source_revision, "3");
  assert.equal(projected.owner_scope, "company:company_1");
  assert.equal(projected.data.company_name, "Archived Company");
  assert.doesNotMatch(JSON.stringify(projected), /DO NOT SHARE|PRIVATE NOTE/);
});
test("native Medusa currency units and fractional unit prices are preserved", () => {
  const projected = projectPublishedOfferDocument(source(), {
    locale: "en",
    format: "pdf",
  });
  assert.equal(projected.data.items[0].unit_price, "€0.001");
  assert.equal(projected.data.items[0].total, "€0.10");
  assert.equal(projected.data.total, "€0.10");
});
test("a requested cart snapshot is not a published merchant offer", () => {
  const p = source();
  p.history = [
    {
      action: "requested",
      revision: 1,
      created_at: "2026-11-01T12:00:00Z",
      snapshot: p.published_snapshot,
    },
  ];
  assert.throws(
    () => projectPublishedOfferDocument(p),
    /published|publication/i,
  );
});
test("non-finite monetary values are refused instead of replaced by zero", () => {
  for (const value of ["NaN", "Infinity", "-Infinity"]) {
    const p = source();
    p.published_snapshot.items[0].unit_price = value;
    assert.throws(
      () => projectPublishedOfferDocument(p),
      /amount|finite|number/i,
    );
  }
});

test("Documents is optional without package loading when the module is absent", async () => {
  const { publishedOfferDocumentCapabilities } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const scope = {
    hasRegistration: () => false,
    resolve: () => {
      throw new Error("must not resolve absent module");
    },
  };
  assert.deepEqual(publishedOfferDocumentCapabilities(scope as never), {
    available: false,
    formats: [],
  });
});
test("capabilities reflect the registered generation providers", async () => {
  const { publishedOfferDocumentCapabilities } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const scope = {
    hasRegistration: () => true,
    resolve: () => ({
      documentProviders: new Map([["pdfmake", { formats: ["pdf"] }]]),
    }),
  };
  assert.deepEqual(publishedOfferDocumentCapabilities(scope as never), {
    available: true,
    formats: ["pdf"],
  });
});

test("template setup is explicit, repeatable and refuses contradictory published versions", async () => {
  const { setupPublishedOfferDocumentTemplates } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const templates: any[] = [];
  const service = {
    documentProviders: new Map([
      ["pdfmake", { formats: ["pdf"] }],
      ["exceljs", { formats: ["xlsx"] }],
    ]),
    listDocumentTemplates: async (filter: any) =>
      templates.filter(
        (row) => row.handle === filter.handle && row.version === filter.version,
      ),
    createDocumentTemplates: async (input: any) => {
      templates.push({ ...input, id: `tpl_${templates.length}` });
      return templates.at(-1);
    },
  };
  const scope: any = {
    hasRegistration: () => true,
    resolve: (key: string) =>
      key === "manta_documents"
        ? service
        : {
            execute: async (_key: string, job: () => Promise<unknown>) => job(),
          },
  };
  assert.equal(
    (await setupPublishedOfferDocumentTemplates(scope)).templates.length,
    4,
  );
  assert.equal(templates.length, 4);
  await setupPublishedOfferDocumentTemplates(scope);
  assert.equal(templates.length, 4);
  await assert.rejects(
    setupPublishedOfferDocumentTemplates(scope, {
      brand: { name: "Changed merchant" },
    }),
    /conflicts|new version/,
  );
  assert.equal(templates.length, 4);
  await setupPublishedOfferDocumentTemplates(scope, {
    version: 2,
    brand: { name: "Changed merchant" },
  });
  assert.equal(templates.length, 8);
});
test("serialized BigNumber raw values preserve exact money and do not invoke binary rounding", () => {
  const p = source();
  (p.published_snapshot.items[0] as any).unit_price = {
    value: "0.001",
    precision: 20,
  };
  (p.published_snapshot as any).total = {
    value: "12345678901234567890.125",
    precision: 24,
  };
  const projected = projectPublishedOfferDocument(p);
  assert.equal(projected.data.items[0].unit_price, "€0.001");
  assert.equal(projected.data.total, "€12,345,678,901,234,567,890.13");
});
test("publication mismatch fails closed instead of rendering a different frozen revision", () => {
  const p = source();
  p.history[0].snapshot = structuredClone(p.published_snapshot);
  p.published_snapshot.items[0].unit_price = "50";
  assert.throws(() => projectPublishedOfferDocument(p), /conflicts|history/);
});

test("legacy currently-published snapshots retain export without guessing a later draft revision", () => {
  const p = source();
  p.history = [];
  p.status = "published";
  assert.equal(projectPublishedOfferDocument(p).source_revision, "9");
  p.status = "draft";
  assert.throws(() => projectPublishedOfferDocument(p), /publication/i);
  p.status = "requested";
  assert.throws(() => projectPublishedOfferDocument(p), /publication/i);
});

function accessFixture() {
  const p = source();
  let active = true;
  let reads = 0;
  let docReads = 0;
  const document: any = {
    id: "doc_1",
    owner_scope: "company:company_1",
    source_ref: "proposition:prop_1",
    source_revision: "3",
    template_handle: "manta-published-offer-en-pdf",
    template_version: 1,
    status: "ready",
    file_id: "private_file",
    access: "private",
    format: "pdf",
    filename: "offer_prop_1_r3.pdf",
  };
  const modules: any = {
    customer: { retrieveCustomer: async (id: string) => ({ id }) },
    b2b_core: {
      retrieveCompany: async (id: string) => ({
        id,
        status: "active",
        name: "CURRENT MUTABLE COMPANY",
      }),
      listBuyers: async (filter: any) =>
        active &&
        filter.company_id === "company_1" &&
        filter.customer_id === "customer_1"
          ? [
              {
                company_id: "company_1",
                customer_id: "customer_1",
                active: true,
              },
            ]
          : [],
    },
    b2b_proposition_management: {
      negotiationFeatures: new Set(["quotation", "sales-proposals"]),
      retrieveProposition: async (id: string) => (id === "prop_1" ? p : null),
    },
    manta_documents: {
      documentProviders: new Map([["pdfmake", { formats: ["pdf"] }]]),
      retrieveGeneratedDocument: async () => {
        docReads++;
        return document;
      },
      listAndCountGeneratedDocuments: async (filters: any) => {
        assert.equal(filters.owner_scope, "company:company_1");
        assert.equal(filters.source_ref, "proposition:prop_1");
        assert.deepEqual(filters.source_revision, ["3"]);
        return [[document], 1];
      },
    },
    file: {
      getDownloadStream: async () => {
        reads++;
        const { Readable } = await import("node:stream");
        return Readable.from([Buffer.from("%PDF-private")]);
      },
    },
    query: {
      graph: async () => {
        throw new Error("Current Order/Cart must not be loaded");
      },
    },
  };
  const rootScope = createMedusaContainer();
  rootScope.register(
    Object.fromEntries(
      Object.entries(modules).map(([key, value]) => [key, asValue(value)]),
    ),
  );
  const scope = rootScope.createScope();
  const req: any = {
    scope,
    params: {
      company_id: "company_1",
      proposition_id: "prop_1",
      document_id: "doc_1",
    },
    query: {},
    auth_context: { actor_type: "customer", actor_id: "customer_1" },
  };
  return {
    p,
    document,
    scope,
    req,
    revoke: () => {
      active = false;
    },
    fileReads: () => reads,
    docReads: () => docReads,
    requester: () =>
      scope.resolve("manta_document_requester", { allowUnregistered: true }),
    rootRequester: () =>
      rootScope.resolve("manta_document_requester", {
        allowUnregistered: true,
      }),
  };
}
test("Store list authorizes current Company membership and returns no private document internals", async () => {
  const { storeListPublishedOfferDocuments } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const f = accessFixture();
  let output: any;
  await storeListPublishedOfferDocuments(f.req, {
    json: (value: any) => {
      output = value;
    },
  } as never);
  assert.deepEqual(f.requester(), {
    actor_type: "customer",
    actor_id: "customer_1",
  });
  assert.equal(
    f.rootRequester(),
    undefined,
    "Request identity must not contaminate the application container",
  );
  assert.equal(output.documents[0].document_id, "doc_1");
  assert.equal(output.documents[0].publication_revision, 3);
  assert.equal(output.documents[0].owner_scope, undefined);
  assert.equal(output.documents[0].template_snapshot, undefined);
  f.revoke();
  await assert.rejects(
    storeListPublishedOfferDocuments(f.req, { json: () => {} } as never),
    /available|access|Company/i,
  );
  assert.equal(f.fileReads(), 0);
});
test("merchant document access preserves the authenticated API key identity for job authorization", async () => {
  const { adminListPublishedOfferDocuments } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const f = accessFixture();
  f.req.auth_context = { actor_type: "api-key", actor_id: "api_key_trusted" };
  let output: any;
  await adminListPublishedOfferDocuments(f.req, {
    json: (value: any) => {
      output = value;
    },
  } as never);
  assert.deepEqual(f.requester(), {
    actor_type: "api-key",
    actor_id: "api_key_trusted",
  });
  assert.equal(f.rootRequester(), undefined);
  assert.equal(output.documents[0].owner_scope, undefined);
  assert.equal(f.fileReads(), 0);
});
test("a different Company or revoked member is rejected before document/File lookup", async () => {
  const { storeDownloadPublishedOfferDocument } =
    await import("../../src/negotiation/lib/document-integration.ts");
  for (const mode of ["company", "revoked"]) {
    const f = accessFixture();
    if (mode === "company") f.req.params.company_id = "company_2";
    else f.revoke();
    await assert.rejects(
      storeDownloadPublishedOfferDocument(f.req, {} as never),
    );
    assert.equal(f.docReads(), 0);
    assert.equal(f.fileReads(), 0);
  }
});
for (const wrong of [
  { owner_scope: "company:other" },
  { source_ref: "proposition:other" },
  { source_revision: "999" },
  { access: "public" },
  { template_handle: "internal-review" },
  { status: "failed" },
])
  test(`source binding rejects ${JSON.stringify(wrong)} before File access`, async () => {
    const { storeDownloadPublishedOfferDocument } =
      await import("../../src/negotiation/lib/document-integration.ts");
    const f = accessFixture();
    Object.assign(f.document, wrong);
    await assert.rejects(
      storeDownloadPublishedOfferDocument(f.req, {} as never),
      /not found/,
    );
    assert.equal(f.fileReads(), 0);
  });
test("authorized download uses a private authenticated stream without a raw URL", async () => {
  const { storeDownloadPublishedOfferDocument } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const { Writable } = await import("node:stream");
  const { default: events } = await import("node:events");
  const f = accessFixture();
  const chunks: Buffer[] = [];
  const headers: Record<string, string> = {};
  const res = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  }) as any;
  res.setHeader = (key: string, value: string) => {
    headers[key] = value;
  };
  const finished = events.once(res, "finish");
  await storeDownloadPublishedOfferDocument(f.req, res);
  await finished;
  assert.equal(Buffer.concat(chunks).toString(), "%PDF-private");
  assert.equal(headers["Cache-Control"], "private, no-store");
  assert.equal(headers["Content-Type"], "application/pdf");
  assert.equal(f.fileReads(), 1);
  assert.deepEqual(f.requester(), {
    actor_type: "customer",
    actor_id: "customer_1",
  });
  assert.equal(f.rootRequester(), undefined);
});

test("the backend facade invokes optional Documents from only the published source and reuses its file", async (t) => {
  const { generatePublishedOfferDocument } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const p = source();
  const captured: OfferWorkflowRequest[] = [];
  const container = createMedusaContainer();
  container.register({
    manta_documents: asValue({
      documentProviders: new Map([["pdfmake", { formats: ["pdf"] }]]),
    }),
    b2b_core: asValue({
      retrieveCompany: async (id: string) => ({
        id, status: "active", name: "CURRENT MUTABLE COMPANY",
      }),
    }),
    b2b_proposition_management: asValue({
      negotiationFeatures: new Set(["quotation", "sales-proposals"]),
      retrieveProposition: async () => p,
    }),
    query: asValue({
      graph: async () => { throw new Error("Current Order/Cart must not be loaded"); },
    }),
  });
  const scope = container.createScope();
  const requester = { actor_type: "user", actor_id: "merchant_1" };
  scope.register({ manta_document_requester: asValue(requester) });
  t.mock.method(documentsPackageLoader, "load", (subpath = "") => {
    assert.equal(subpath, "/workflows");
    return {
      generateDocumentWorkflow: (receivedScope: MedusaContainer) => {
        assert.equal(receivedScope, scope);
        assert.deepEqual(receivedScope.resolve("manta_document_requester"), requester);
        return {
          run: async ({ input }: { input: OfferWorkflowRequest }) => {
            captured.push(structuredClone(input));
            assert.equal(input.owner_scope, "company:company_1");
            assert.equal(input.source_ref, "proposition:prop_1");
            assert.equal(input.source_revision, "3");
            assert.equal(input.access, "private");
            assert.equal(input.data.company_name, "Archived Company");
            assert.equal(input.data.total, "€0.10");
            assert.doesNotMatch(JSON.stringify(input), /DO NOT SHARE|PRIVATE NOTE|CURRENT MUTABLE/);
            return { result: { ...input, id: "doc_1", status: "ready", file_id: "file_1" } };
          },
        };
      },
    };
  });
  const first = await generatePublishedOfferDocument(scope, {
    company_id: "company_1", proposition_id: "prop_1",
  });
  assert.equal(first.publication_revision, 3);
  assert.equal(first.file_id, "file_1");
  p.revision = 10;
  const replay = await generatePublishedOfferDocument(scope, {
    company_id: "company_1", proposition_id: "prop_1",
  });
  assert.equal(replay.document_id, first.document_id);
  assert.equal(replay.file_id, first.file_id);
  assert.equal(captured.length, 2);
  assert.deepEqual(captured[1], captured[0], "Private revision changes must preserve the published request and idempotency key");
  assert.equal("source_ref" in first, false);
  assert.equal(container.resolve("manta_document_requester", { allowUnregistered: true }), undefined);
});

test("async Documents capabilities require an application-owned offer profile", async () => {
  const { publishedOfferDocumentCapabilities } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const service = {
    jobProviders: new Map([["shop-pdf", { formats: ["pdf"] }]]),
    documentProviders: new Map(),
  };
  const scope = {
    hasRegistration: () => true,
    resolve: (key: string) =>
      key === "manta_documents"
        ? service
        : {
            "pdf:en": {
              provider_id: "shop-pdf",
              templateRef: "published-offer",
              version: 1,
            },
          },
  };
  assert.deepEqual(publishedOfferDocumentCapabilities(scope as never), {
    available: true,
    formats: ["pdf"],
    locales: { pdf: ["en"] },
  });
});

test("async offer facade admits app-owned provider input from the published revision", async (t) => {
  const { generatePublishedOfferDocument } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const published = source();
  const captured: OfferJobRequest[] = [];
  const actors: string[] = [];
  const container = createMedusaContainer();
  container.register({
    manta_documents: asValue({
      jobProviders: new Map([["shop-pdf", { formats: ["pdf"] }]]),
    }),
    manta_offer_document_profiles: asValue({
      "pdf:en": { provider_id: "shop-pdf", templateRef: "offer-v2", version: 2 },
    }),
    b2b_core: asValue({
      retrieveCompany: async (id: string) => ({
        id, status: "active", name: "CURRENT MUTABLE COMPANY",
      }),
    }),
    b2b_proposition_management: asValue({
      negotiationFeatures: new Set(["quotation", "sales-proposals"]),
      retrieveProposition: async () => published,
    }),
    query: asValue({
      graph: async () => { throw new Error("Current Order/Cart must not be loaded"); },
    }),
  });
  t.mock.method(documentsPackageLoader, "load", (subpath = "") => {
    assert.equal(subpath, "");
    return {
      submitDocumentJob: async (receivedScope: MedusaContainer, request: OfferJobRequest) => {
        const requester = receivedScope.resolve<{ actor_type: string; actor_id: string }>("manta_document_requester");
        assert.equal(requester.actor_type, "user");
        actors.push(requester.actor_id);
        captured.push(structuredClone(request));
        return { ...request, id: "job_offer", status: "queued", file_id: null };
      },
    };
  });
  const scope = container.createScope();
  scope.register({ manta_document_requester: asValue({ actor_type: "user", actor_id: "merchant_1" }) });
  const result = await generatePublishedOfferDocument(scope, {
    company_id: "company_1", proposition_id: "prop_1",
  });
  assert.equal(result.template_version, 2);
  assert.equal(result.status, "queued");
  assert.equal(result.file_id, null);
  assert.equal(result.publication_revision, 3);
  const request = captured[0];
  assert.ok(request);
  assert.equal(request.provider_id, "shop-pdf");
  assert.equal(request.input.templateRef, "offer-v2");
  assert.equal(request.input.data.company_name, "Archived Company");
  assert.doesNotMatch(JSON.stringify(request), /DO NOT SHARE|PRIVATE NOTE|CURRENT MUTABLE/);
  assert.equal(request.owner_scope, "company:company_1");
  assert.equal(request.source_ref, "proposition:prop_1");
  assert.equal(request.source_revision, "3");
  assert.equal(request.access, "private");
  assert.match(request.idempotency_key, /^published-offer:[a-f0-9]{64}$/);
  const otherScope = container.createScope();
  otherScope.register({ manta_document_requester: asValue({ actor_type: "user", actor_id: "merchant_2" }) });
  await generatePublishedOfferDocument(otherScope, {
    company_id: "company_1", proposition_id: "prop_1",
  });
  assert.deepEqual(actors, ["merchant_1", "merchant_2"]);
  assert.notEqual(captured[1].idempotency_key, request.idempotency_key, "Another actor must not share the private job idempotency key");
  assert.equal(container.resolve("manta_document_requester", { allowUnregistered: true }), undefined);
});

test("offer profiles use native negotiation module options without an app-global loader", async () => {
  const { publishedOfferDocumentCapabilities } =
    await import("../../src/negotiation/lib/document-integration.ts");
  const documents = {
    jobProviders: new Map([["configured-pdf", { formats: ["pdf"] }]]),
    documentProviders: new Map(),
  };
  const engine = {
    documentProfiles: {
      "pdf:fr": {
        provider_id: "configured-pdf",
        templateRef: "offer-v2",
        version: 2,
      },
    },
  };
  const scope = {
    hasRegistration: (key: string) => key !== "manta_offer_document_profiles",
    resolve: (key: string) => {
      if (key === "manta_documents") return documents;
      if (key === "b2b_proposition_management") return engine;
      throw new Error("Unexpected global dependency");
    },
  };
  assert.deepEqual(publishedOfferDocumentCapabilities(scope as never), {
    available: true,
    formats: ["pdf"],
    locales: { pdf: ["fr"] },
  });
});

test("an unpriced destination must not be printed as free shipping or a final payable amount",()=>{
  const p=source();
  Object.assign(p.published_snapshot,{delivery_deferred:{version:1},shipping_methods:[]});
  for (const locale of ["en","fr"] as const) {
    const {data}=projectPublishedOfferDocument(p,{locale,format:"pdf"});
    assert.equal(data.total,"—");
    assert.equal(data.tax_total,"—");
    assert.equal(data.shipping_total,"—");
    assert.match(data.public_notes,/destination/);
    assert.match(data.public_notes,/Public delivery conditions/);
  }
});
test("a genuinely free quoted method retains zero and the quoted total",()=>{
  const p=source();
  Object.assign(p.published_snapshot,{delivery_deferred:{version:1},shipping_address:p.published_snapshot.billing_address,shipping_methods:[{amount:0}]});
  const {data}=projectPublishedOfferDocument(p,{locale:"en",format:"pdf"});
  assert.equal(data.shipping_total,"€0.00");
  assert.equal(data.total,"€0.10");
  assert.match(data.public_notes,/Changing delivery/);
});
