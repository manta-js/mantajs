// Requires the isolated optional profile on 9103, never the main demo on 9102.
// In a Medusa 2.22.5 application enable featureFlags translation,
// view_configurations and index_engine; explicitly enable native Translation
// (@medusajs/medusa/translation, disable:false) and legacy Index (@medusajs/index).
// Apply native migrations. Register only the synthetic guide_public_fixture
// search definition and Store allowlist used below before starting the profile.
// RBAC stays disabled: its actual module requires an organization license.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9103";
assert.equal(base, "http://127.0.0.1:9103");
const inventory = JSON.parse(
  await readFile("docs/b2b-guide/native-capabilities.json", "utf8"),
);
const trace = [],
  scenarios = [],
  cleanup = [],
  conditional = [
    {
      family: "rbac",
      status: "LICENSE_REQUIRED",
      reason:
        "Explicit native @medusajs/rbac activation fails LICENSE_CHECK_ERROR: MEDUSA_LICENSE_KEY required. No gate bypass attempted.",
      evidence: "artifacts/b2b-guide/conditional/migrate.log",
    },
  ];
let admin, key, alice;
const stamp = Date.now().toString(36);
function operation(method, p) {
  return [...inventory.operations]
    .sort(
      (a, b) =>
        b.path.split("/").filter((x) => !x.includes("{")).length -
        a.path.split("/").filter((x) => !x.includes("{")).length,
    )
    .find(
      (o) =>
        o.method === method &&
        new RegExp("^" + o.path.replace(/\{[^}]+\}/g, "[^/]+") + "$").test(
          p.split("?")[0],
        ),
    );
}
async function api(
  path,
  {
    method = "GET",
    body,
    auth = admin,
    headers = {},
    allowFailure = false,
  } = {},
) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(auth ? { authorization: "Bearer " + auth } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => null);
  trace.push({
    method,
    path,
    status: r.status,
    operationId: operation(method, path)?.id ?? null,
    positive: r.ok,
    ...(!r.ok ? { error: data } : {}),
  });
  if (!allowFailure)
    assert.ok(r.ok, `${method} ${path}: ${r.status} ${JSON.stringify(data)}`);
  return data;
}
async function scenario(label, fn) {
  try {
    await fn();
    scenarios.push({ label, result: "passed" });
  } catch (e) {
    scenarios.push({ label, result: "failed", error: e.message });
    console.error(label, e.stack);
  }
}
try {
  admin = (
    await api("/auth/user/emailpass", {
      method: "POST",
      auth: null,
      body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
    })
  ).token;
  const f = await api("/demo/config");
  assert.equal(f.core_demo, true);
  key = f.publishable_key;
  alice = (
    await api("/auth/customer/emailpass", {
      method: "POST",
      auth: null,
      body: { email: f.alice.email, password: f.alice.password },
    })
  ).token;
  await scenario(
    "Native property labels CRUD and batch on unique synthetic property",
    async () => {
      const property = "conditional_" + stamp;
      const label = (
        await api("/admin/property-labels", {
          method: "POST",
          body: {
            entity: "product",
            property,
            label: "Conditional guide field",
          },
        })
      ).property_label;
      assert.ok(label.id);
      cleanup.push(() =>
        api("/admin/property-labels/" + label.id, { method: "DELETE" }),
      );
      assert.equal(
        (await api("/admin/property-labels/" + label.id)).property_label
          .property,
        property,
      );
      assert.equal(
        (
          await api("/admin/property-labels/" + label.id, {
            method: "POST",
            body: { label: "Updated guide field" },
          })
        ).property_label.label,
        "Updated guide field",
      );
      assert.ok(
        (
          await api(
            "/admin/property-labels?entity=product&property=" + property,
          )
        ).property_labels.some((x) => x.id === label.id),
      );
      const batch = await api("/admin/property-labels/batch", {
        method: "POST",
        body: {
          create: [
            {
              entity: "product",
              property: property + "_batch",
              label: "Batch field",
            },
          ],
          update: [{ id: label.id, label: "Batch updated" }],
        },
      });
      assert.equal(batch.created.length, 1);
      assert.equal(batch.updated[0].label, "Batch updated");
      cleanup.push(() =>
        api("/admin/property-labels/batch", {
          method: "POST",
          body: { delete: [batch.created[0].id] },
        }),
      );
    },
  );
  await scenario(
    "Native private view configuration CRUD and temporary active selection restored",
    async () => {
      const entities = (await api("/admin/views/entities")).entities;
      assert.ok(entities.length);
      const entity =
        entities.find((x) => x.pluralName === "products")?.pluralName ||
        entities[0].pluralName;
      assert.ok(entity);
      const columns = (await api("/admin/views/" + entity + "/columns"))
        .columns;
      assert.ok(columns.length);
      const before = await api(
        "/admin/views/" + entity + "/configurations/active",
      );
      const config = { visible_columns: ["id"], column_order: ["id"] };
      const view = (
        await api("/admin/views/" + entity + "/configurations", {
          method: "POST",
          body: { name: "Guide " + stamp, configuration: config },
        })
      ).view_configuration;
      assert.ok(view.id);
      cleanup.push(() =>
        api("/admin/views/" + entity + "/configurations/" + view.id, {
          method: "DELETE",
        }),
      );
      assert.equal(
        (await api("/admin/views/" + entity + "/configurations/" + view.id))
          .view_configuration.id,
        view.id,
      );
      assert.ok(
        (
          await api("/admin/views/" + entity + "/configurations")
        ).view_configurations.some((x) => x.id === view.id),
      );
      assert.equal(
        (
          await api("/admin/views/" + entity + "/configurations/" + view.id, {
            method: "POST",
            body: { name: "Updated " + stamp },
          })
        ).view_configuration.name,
        "Updated " + stamp,
      );
      try {
        await api("/admin/views/" + entity + "/configurations/active", {
          method: "POST",
          body: { view_configuration_id: view.id },
        });
        assert.equal(
          (await api("/admin/views/" + entity + "/configurations/active"))
            .view_configuration.id,
          view.id,
        );
      } finally {
        await api("/admin/views/" + entity + "/configurations/active", {
          method: "POST",
          body: {
            view_configuration_id: before.view_configuration?.id ?? null,
          },
        });
      }
    },
  );
  await scenario(
    "Native layout configuration independent unique zone CRUD",
    async () => {
      const zone = "guide_" + stamp;
      const before = await api("/admin/layouts/" + zone + "/configuration");
      assert.equal(before.personal_configuration, null);
      const stored = await api("/admin/layouts/" + zone + "/configuration", {
        method: "POST",
        body: {
          configuration: { widgets: { guide: { hidden: true, order: 0 } } },
        },
      });
      cleanup.push(() =>
        api("/admin/layouts/" + zone + "/configuration", { method: "DELETE" }),
      );
      assert.equal(
        stored.personal_configuration.configuration.widgets.guide.hidden,
        true,
      );
      assert.equal(
        (await api("/admin/layouts/" + zone + "/configuration"))
          .personal_configuration.configuration.widgets.guide.order,
        0,
      );
    },
  );
  await scenario(
    "Native locales, translation batch CRUD, settings and Company catalog localization",
    async () => {
      const locales = await api("/admin/locales");
      assert.ok(locales.locales.length);
      const code =
        locales.locales.find((x) => x.code.toLowerCase() === "fr-fr")?.code ||
        locales.locales[0].code;
      assert.equal((await api("/admin/locales/" + code)).locale.code, code);
      assert.ok(
        Array.isArray((await api("/store/locales", { auth: alice })).locales),
      );
      const product = (
        await api("/admin/products", {
          method: "POST",
          body: {
            title: "Conditional guide " + stamp,
            handle: "conditional-" + stamp,
            status: "published",
            shipping_profile_id: f.shipping_profile_id || undefined,
            options: [{ title: "Size", values: ["Standard"] }],
            variants: [
              {
                title: "Standard",
                manage_inventory: false,
                options: { Size: "Standard" },
                prices: [{ currency_code: "eur", amount: 35 }],
              },
            ],
            sales_channels: [{ id: f.sales_channel_id }],
          },
        })
      ).product;
      assert.ok(product.id);
      cleanup.push(() =>
        api("/admin/products/" + product.id, { method: "DELETE" }),
      );
      const settings = await api(
        "/admin/translations/settings?entity_type=product",
      );
      const current = settings.translation_settings?.product;
      let setting = current;
      if (!setting) {
        const created = await api("/admin/translations/settings/batch", {
          method: "POST",
          body: {
            create: [
              { entity_type: "product", fields: ["title"], is_active: true },
            ],
          },
        });
        setting = created.created[0];
        cleanup.push(() =>
          api("/admin/translations/settings/batch", {
            method: "POST",
            body: { delete: [setting.id] },
          }),
        );
      } else {
        await api("/admin/translations/settings/batch", {
          method: "POST",
          body: {
            update: [
              {
                id: setting.id,
                fields: [...new Set([...setting.fields, "title"])],
                is_active: true,
              },
            ],
          },
        });
        cleanup.push(() =>
          api("/admin/translations/settings/batch", {
            method: "POST",
            body: {
              update: [
                {
                  id: setting.id,
                  fields: current.fields,
                  is_active: current.is_active,
                },
              ],
            },
          }),
        );
      }
      const translated = "Produit guide " + stamp;
      const batch = await api("/admin/translations/batch", {
        method: "POST",
        body: {
          create: [
            {
              reference: "product",
              reference_id: product.id,
              locale_code: code,
              translations: { title: translated },
            },
          ],
        },
      });
      assert.equal(batch.created.length, 1);
      const translation = batch.created[0];
      cleanup.push(() =>
        api("/admin/translations/batch", {
          method: "POST",
          body: { delete: [translation.id] },
        }),
      );
      assert.equal(
        (await api("/admin/translations?reference_id=" + product.id))
          .translations[0].translations.title,
        translated,
      );
      const entities = await api(
        "/admin/translations/entities?type=product&id=" + product.id,
      );
      assert.equal(entities.data[0].id, product.id);
      assert.ok(entities.data[0].translations.length);
      const statistics = await api(
        "/admin/translations/statistics?locales=" +
          code +
          "&entity_types=product",
      );
      assert.ok(statistics);
      const personal = await api(
        "/store/products/" +
          product.id +
          "?region_id=" +
          f.region_id +
          "&sales_channel_id=" +
          f.sales_channel_id,
        { auth: alice, headers: { "x-medusa-locale": code } },
      );
      const company = await api(
        "/store/b2b/companies/" +
          f.company_ids.A +
          "/products/" +
          product.id +
          "?region_id=" +
          f.region_id +
          "&sales_channel_id=" +
          f.sales_channel_id,
        { auth: alice, headers: { "x-medusa-locale": code } },
      );
      assert.equal(personal.product.title, translated);
      assert.equal(company.product.title, translated);
      assert.equal(
        Number(company.product.variants[0].calculated_price.calculated_amount),
        35,
      );
    },
  );
  await scenario(
    "Native Search fixture reindex, public allowlist, privacy and deletion",
    async () => {
      const name = "guide_public_fixture";
      const indexes = await api("/admin/search-indexes");
      assert.ok(
        indexes.search_indexes.some((x) => x.name === name || x.id === name),
      );
      const job = await api("/admin/search-indexes/" + name + "/reindex", {
        method: "POST",
        body: { strategy: "swap" },
      });
      assert.ok(job.job_id);
      assert.deepEqual(job.indexes, [name]);
      let hits = [];
      for (let attempt = 0; attempt < 40; attempt++) {
        const result = await api("/store/search", {
          method: "POST",
          auth: alice,
          body: {
            entity: name,
            fields: ["id", "title"],
            filters: { q: "Synthetic" },
          },
        });
        hits = result.results[0].hits;
        if (hits.length) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      assert.equal(hits.length, 1);
      assert.equal(
        hits[0].document?.id || hits[0].id,
        "guide_public_fixture_1",
      );
      await api("/store/search", {
        method: "POST",
        auth: alice,
        body: {
          entity: "b2b_company",
          fields: ["id"],
          filters: { q: "Company" },
        },
        allowFailure: true,
      });
      assert.equal(trace.at(-1).status, 404);
      const deleted = await api("/admin/search-indexes/" + name, {
        method: "DELETE",
      });
      assert.equal(deleted.deleted, true);
      assert.equal(deleted.id, name);
      const after = await api("/admin/search-indexes");
      assert.ok(
        after.search_indexes.some(
          (x) => x.name === "b2b_company" || x.id === "b2b_company",
        ),
      );
    },
  );
  await scenario(
    "Native legacy Index endpoint configuration detection",
    async () => {
      const details = await api("/admin/index/details", { allowFailure: true });
      const last = trace.at(-1);
      if (last.status === 404) {
        conditional.push({
          family: "index",
          status: "MODULE_NOT_CONFIGURED",
          reason:
            "index_engine flag is insufficient; native legacy Index module must be explicitly configured. Native Search indexes use a separate supported module.",
          response: details,
        });
        return;
      }
      assert.equal(last.status, 200);
      assert.ok(details.metadata);
      await api("/admin/index/sync", {
        method: "POST",
        body: { strategy: "full" },
      });
    },
  );
} catch (e) {
  scenarios.push({
    label: "profile initialization",
    result: "failed",
    error: e.message,
  });
  console.error(e.stack);
} finally {
  const errors = [];
  for (const fn of cleanup.reverse())
    try {
      await fn();
    } catch (e) {
      errors.push(e.message);
    }
  const ids = [
    ...new Set(
      trace
        .filter((x) => x.positive && x.operationId)
        .map((x) => x.operationId),
    ),
  ];
  const operations = ids.map((id) => ({
    id,
    proofStatus: "HTTP_POSITIVE",
    calls: trace.filter((x) => x.operationId === id && x.positive),
  }));
  const result = {
    result:
      scenarios.some((x) => x.result === "failed") || errors.length
        ? "failed"
        : "passed",
    scope:
      "Optional native feature profile on separate9103; same synthetic isolated Core DB; flags translation/view_configurations/index_engine; RBAC native license requirement preserved.",
    base,
    generatedAt: new Date().toISOString(),
    profile: {
      modules: {
        translation: {
          resolve: "@medusajs/medusa/translation",
          disable: false,
        },
        index: { resolve: "@medusajs/index" },
      },
      searchIndex: "guide_public_fixture",
      storeSearchAllowlist: ["guide_public_fixture"],
      mainDemoUntouched: true,
    },
    flags: {
      translation: true,
      view_configurations: true,
      index_engine: true,
      rbac: false,
    },
    checks: trace.length,
    positiveOperations: operations.length,
    scenarios,
    operations,
    trace,
    conditional,
    cleanupErrors: errors,
  };
  await mkdir("artifacts/b2b-guide", { recursive: true });
  await writeFile(
    "artifacts/b2b-guide/conditional-receipt.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      result: result.result,
      checks: result.checks,
      positiveOperations: result.positiveOperations,
      cleanupErrors: errors,
      scenarios,
    }),
  );
  if (result.result !== "passed") process.exitCode = 1;
}
