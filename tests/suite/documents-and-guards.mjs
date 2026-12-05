import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { createHash } from "node:crypto";
function workbookXml(bytes) {
  const documents = [];
  for (let cursor = 0; cursor + 46 <= bytes.length; cursor++) {
    if (bytes.readUInt32LE(cursor) !== 0x02014b50) continue;
    const size = bytes.readUInt32LE(cursor + 20),
      nameSize = bytes.readUInt16LE(cursor + 28);
    const name = bytes.subarray(cursor + 46, cursor + 46 + nameSize).toString();
    if (!name.endsWith(".xml")) continue;
    const offset = bytes.readUInt32LE(cursor + 42);
    const start =
      offset +
      30 +
      bytes.readUInt16LE(offset + 26) +
      bytes.readUInt16LE(offset + 28);
    const compressed = bytes.subarray(start, start + size);
    documents.push(
      (bytes.readUInt16LE(cursor + 10) === 8
        ? inflateRawSync(compressed)
        : compressed
      ).toString(),
    );
  }
  assert.ok(documents.length, "Real workbook XML entries required");
  return documents.join("\n");
}
async function readyOffer(s, path, job) {
  const deadline = Date.now() + 30000;
  while (job.status !== "ready") {
    assert.ok(
      !["failed", "cancelled"].includes(job.status),
      `Offer document failed: ${job.status}`,
    );
    assert.ok(
      Date.now() < deadline,
      "Async offer document did not become ready",
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    const listed = await s.admin(path);
    job =
      listed.documents.find((row) => row.document_id === job.document_id) ??
      job;
  }
  return job;
}
async function readyDocument(s, job) {
  const deadline = Date.now() + 30000;
  while (job.status !== "ready") {
    assert.ok(
      !["failed", "cancelled"].includes(job.status),
      `Document failed: ${job.error_code}`,
    );
    assert.ok(Date.now() < deadline, "Async document did not become ready");
    await new Promise((resolve) => setTimeout(resolve, 100));
    job = (await s.admin(`/admin/manta/documents/${job.id}`)).document;
  }
  return job;
}
export async function freezePublishedDocument(s) {
  const options = { format: "xlsx", locale: "en", template_version: 1 };
  const path = `${s.scoped(s.offerId)}/documents`;
  const admitted = (await s.admin(path, "POST", options, 202)).document;
  const generated = await readyOffer(s, path, admitted);
  assert.equal(generated.publication_revision, 1);
  s.frozenDocument = generated;
}
export async function assertFrozenPrivateRevision(s) {
  const generated = (
    await s.admin(
      `${s.scoped(s.offerId)}/documents`,
      "POST",
      { format: "xlsx", locale: "en", template_version: 1 },
      201,
    )
  ).document;
  assert.equal(generated.document_id, s.frozenDocument.document_id);
  assert.equal(generated.checksum, s.frozenDocument.checksum);
  assert.equal(generated.publication_revision, 1);
}
export async function offerDocuments(s) {
  const { admin, store, scoped, publicPath, fixture, scenario } = s;
  await scenario(
    "Published PDF/XLSX private bytes and pinned idempotent template",
    async () => {
      for (const format of ["pdf", "xlsx"])
        for (const locale of ["en", "fr"]) {
          const path = `${scoped(s.offerId)}/documents`;
          const options = { format, locale, template_version: 1 };
          const admitted = (await admin(path, "POST", options, 202)).document;
          const generated = await readyOffer(s, path, admitted);
          assert.equal(generated.status, "ready");
          assert.equal(generated.publication_revision, 2);
          assert.equal(generated.template_version, 1);
          assert.ok(generated.file_id && generated.byte_size > 0);
          const again = (await admin(path, "POST", options, 201)).document;
          assert.equal(again.document_id, generated.document_id);
          const download = `${publicPath(s.offerId)}/documents/${generated.document_id}/download`;
          const data = await s.http(
            "GET",
            download,
            undefined,
            s.alice,
            200,
            {},
            true,
          );
          assert.equal(data.bytes.length, generated.byte_size);
          assert.equal(
            createHash("sha256").update(data.bytes).digest("hex"),
            generated.checksum,
          );
          assert.ok(data.headers.get("cache-control").includes("private"));
          if (format === "pdf") {
            assert.equal(data.bytes.subarray(0, 5).toString(), "%PDF-");
            assert.ok(
              data.headers.get("content-type").startsWith("application/pdf"),
            );
          } else {
            assert.equal(data.bytes.subarray(0, 2).toString(), "PK");
            assert.ok(
              data.headers.get("content-type").includes("spreadsheetml"),
            );
            assert.match(
              workbookXml(data.bytes),
              /0[.,]001/,
              "Native price0.001 preserved in workbook cells",
            );
          }
          await store(download, "GET", undefined, 403, s.bob);
          await store(
            `${publicPath(s.offerId, fixture.company_ids.B)}/documents/${generated.document_id}/download`,
            "GET",
            undefined,
            [403, 404],
          );
          await s.http(
            "GET",
            `/static/${encodeURIComponent(generated.file_id)}`,
            undefined,
            undefined,
            404,
          );
          s.documentId = generated.document_id;
        }
      const listed = await store(`${publicPath(s.offerId)}/documents`);
      assert.equal(
        listed.documents.filter((row) => row.publication_revision === 2).length,
        4,
      );
    },
  );
}
export async function workflowGuards(s) {
  await s.scenario(
    "Generic workflow runner and continuations refuse privileged encoded/case names",
    async () => {
      const names = [
        "manta-document-job",
        "manta-document-job-await-worker",
        "manta-generate-document",
        "manta-generate-document-file",
        "set-purchase-minimum",
        "evaluate-purchase-minimum",
        "manta-generate-published-offer-document",
        "manta-generate-published-offer-document-file",
      ];
      for (const name of names)
        for (const encoded of [
          name,
          name.toUpperCase(),
          `%${name.charCodeAt(0).toString(16)}${name.slice(1)}`,
        ]) {
          for (const suffix of ["run", "steps/success", "steps/failure"]) {
            await s.admin(
              `/admin/workflows-executions/${encoded}/${suffix}`,
              "POST",
              {
                input: {},
                transaction_id: "suite-synthetic",
                step_id: "suite-synthetic",
              },
              403,
            );
          }
        }
      // Fixture registers a real harmless workflow; a404 would hide an over-broad guard.
      const transactionId = `suite-public-probe-${Date.now()}`;
      const allowed = await s.admin(
        "/admin/workflows-executions/suite-integration-public-probe/run",
        "POST",
        {
          transaction_id: transactionId,
          input: { marker: "synthetic-public-probe" },
        },
      );
      assert.equal(
        allowed.acknowledgement.workflowId,
        "suite-integration-public-probe",
      );
      assert.equal(allowed.acknowledgement.transactionId, transactionId);
      assert.equal(
        allowed.acknowledgement.hasFinished,
        true,
        "Native workflow must finish its marker-validating step",
      );
      assert.equal(allowed.acknowledgement.hasFailed, false);
    },
  );
}
export async function globalAuthorization(s) {
  const query =
    "/admin/b2b/purchase-rules?scope=shop&scope_id=default&currency_code=eur";
  await s.scenario(
    "Native merchant session authorizes Purchase global API",
    async () => {
      const login = await s.http(
        "POST",
        "/auth/session",
        {},
        s.merchant,
        200,
        {},
        true,
      );
      const cookie = login.headers.get("set-cookie");
      assert.ok(cookie, "Native session cookie required");
      await s.http("GET", query, undefined, undefined, 200, {
        cookie: cookie.split(";")[0],
      });
    },
  );
  await s.scenario(
    "Purchase native Basic secret API key works and cannot impersonate commercial User",
    async () => {
      assert.ok(
        s.fixture.secret_api_key,
        "Seed must provide real native secret API key",
      );
      assert.ok(
        s.offerId,
        "A real commercial offer must exist before its authorization is tested",
      );
      const extra = {
        authorization: `Basic ${Buffer.from(`${s.fixture.secret_api_key}:`).toString("base64")}`,
      };
      await s.http("GET", query, undefined, undefined, 200, extra);
      await s.http(
        "GET",
        "/admin/manta/documents",
        undefined,
        undefined,
        200,
        extra,
      );
      await s.http(
        "GET",
        "/admin/manta/documents/templates",
        undefined,
        undefined,
        410,
        extra,
      );
      await s.http(
        "POST",
        `${s.scoped(s.offerId)}/documents`,
        { format: "pdf" },
        undefined,
        [401, 403],
        extra,
      );
      await s.http("GET", query, undefined, undefined, 401);
    },
  );
  if (s.fixture.native_rbac?.enabled !== true) {
    assert.ok(
      s.fixture.native_rbac?.reason,
      "Explicit native RBAC applicability evidence required",
    );
    s.receipt.scenarios.push({
      name: "Company-scoped native User denied global libraries",
      status: "not_applicable",
      reason: s.fixture.native_rbac.reason,
    });
    s.save();
    return;
  }
  await s.scenario(
    "Company-scoped native User denied both global libraries",
    async () => {
      assert.ok(
        s.fixture.company_merchant,
        "Seed must provide Company-scoped native User",
      );
      const actor = s.fixture.company_merchant;
      const auth = await s.http("POST", "/auth/user/emailpass", {
        email: actor.email,
        password: actor.password,
      });
      await s.http("GET", query, undefined, auth.token, 403);
      await s.http("GET", "/admin/manta/documents", undefined, auth.token, 403);
      await s.http(
        "GET",
        "/admin/manta/documents/templates",
        undefined,
        auth.token,
        403,
      );
    },
  );
}
export async function revokedDownload(s) {
  await s.scenario(
    "Previously authenticated revoked buyer cannot download private offer File",
    async () => {
      assert.ok(
        s.offerId && s.documentId,
        "A real published private document is required for revocation",
      );
      const membership = `/admin/b2b/companies/${s.c}/buyers`;
      await s.admin(
        `${membership}/${s.fixture.alice.id}`,
        "DELETE",
        undefined,
        204,
      );
      try {
        await s.store(
          `${s.publicPath(s.offerId)}/documents/${s.documentId}/download`,
          "GET",
          undefined,
          403,
        );
      } finally {
        await s.admin(
          membership,
          "POST",
          { customer_id: s.fixture.alice.id },
          201,
        );
      }
    },
  );
}
export async function standaloneDocuments(s) {
  await s.scenario(
    "Configured app CSV provider admits private job and prevents formula injection",
    async () => {
      const handle = `suite-csv-${Date.now()}`;
      await s.admin("/admin/manta/documents/templates", "POST", {}, 410);
      const values = [
        "=SUM(1,2)",
        "+formula",
        "-formula",
        "@formula",
        " ordinary",
        "0.001",
      ];
      const body = {
        provider_id: "suite-csv",
        source_ref: `suite:${handle}`,
        source_revision: "1",
        format: "csv",
        input: { rows: values.map((value) => [value]) },
        idempotency_key: `suite:${handle}`,
        filename: "synthetic-private.csv",
        access: "private",
      };
      const admitted = (
        await s.admin("/admin/manta/documents", "POST", body, 202)
      ).document;
      const document = await readyDocument(s, admitted);
      const replay = (
        await s.admin("/admin/manta/documents", "POST", body, 202)
      ).document;
      assert.equal(document.id, replay.id);
      const result = await s.http(
        "GET",
        `/admin/manta/documents/${document.id}/download`,
        undefined,
        s.merchant,
        200,
        {},
        true,
      );
      const text = result.bytes.toString();
      for (const value of values.slice(0, 4))
        assert.ok(
          text.includes(`'${value}`),
          `CSV formula neutralized: ${value}`,
        );
      assert.ok(text.includes("0.001"));
      await s.http(
        "GET",
        `/static/${encodeURIComponent(document.file_id)}`,
        undefined,
        undefined,
        404,
      );
    },
  );
}
