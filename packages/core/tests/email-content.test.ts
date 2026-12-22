import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { invitationEmailContent, memberAddedEmailContent, invitationEmailFrom } from "../src/emails";
import { ResendNotificationProvider } from "../src/notification-resend/service";
import { deliverCompanyInvitation } from "../src/lib/admission-api";
import resendModule from "../src/notification-resend";

test("Resend is an explicit native provider module export", () => {
  assert.equal(resendModule.module, "notification");
  assert.deepEqual(resendModule.services, [ResendNotificationProvider]);
});

test("the actual native Cloud provider forwards rendered content for both Core messages", async () => {
  const require = createRequire(__filename);
  const { MedusaCloudEmailNotificationProvider } = require(require.resolve("@medusajs/notification").replace(/index\.js$/, "providers/medusa-cloud-email.js"));
  const original = globalThis.fetch, payloads: any[] = [];
  globalThis.fetch = async (_url: any, init: any) => { payloads.push(JSON.parse(init.body)); return new Response('{"id":"cloud-test"}', { status: 200 }); };
  try {
    const cloud = new MedusaCloudEmailNotificationProvider({}, { api_key: "fixture-only", endpoint: "https://cloud.example" });
    const contents = [await invitationEmailContent({ companyName: "Example", invitationUrl: "https://shop.example/accept?token=fictional", expiresAt: "2026-12-20" }), await memberAddedEmailContent({ companyName: "Example", customerName: "Camille" })];
    for (const content of contents) await cloud.send({ from: "sender@example.test", to: "fictional@example.test", channel: "email", template: "retained-template", data: { canonical: true }, content });
    assert.deepEqual(payloads.map(row => row.content), contents);
    assert.ok(payloads.every(row => row.template === "retained-template" && row.data.canonical && row.from === "sender@example.test"));
  } finally { globalThis.fetch = original; }
});

test("both React emails escape company names; invitation URLs escape attributes and unsafe schemes fail", async () => {
  const companyName = '<script>alert("company")</script>\r\nBcc: other';
  const invitation = await invitationEmailContent({ companyName, invitationUrl: 'https://shop.example/accept?token=abc&name="test"', expiresAt: "2026-12-20" });
  const notice = await memberAddedEmailContent({ companyName, customerName: "<img src=x>" });
  for (const content of [invitation, notice]) { assert.doesNotMatch(content.subject, /[\r\n]/); assert.doesNotMatch(content.html, /<script>|<img src=x>/); assert.match(content.html, /&lt;script&gt;/); }
  assert.match(invitation.html, /Accept invitation/); assert.match(invitation.html, /&amp;name=/); assert.doesNotMatch(notice.html, /href=/);
  await assert.rejects(invitationEmailContent({ companyName: "Company", invitationUrl: "javascript:alert(1)", expiresAt: "later" }), /Invalid invitation URL/);
});

test("native invitation notification contains rendered subject/html and retains template/data; OFF stays OFF", async () => {
  for (const enabled of [true, false]) {
    const sent: any[] = [];
    const row = { id: "inv", company_id: "company", email: "member@example.test", expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() };
    const service = { listAdmissionSettings: async () => [{ enabled, accept_url: "https://shop.example/accept" }], retrieveCompany: async () => ({ name: "Company & Sons" }), recordInvitationDeliveryAtomic: async () => ({ applied: true, invitation: row }) };
    const req: any = { scope: { resolve: (name: string) => name === "b2b_core" ? service : { createNotifications: async (input: any) => { sent.push(input); } } } };
    await deliverCompanyInvitation(req, { invitation: row, token: "opaque-token" });
    assert.equal(sent.length, enabled ? 1 : 0);
    if (enabled) { assert.equal(sent[0].template, "manta-company-invitation"); assert.match(sent[0].content.subject, /Company & Sons/); assert.match(sent[0].content.html, /Company &amp; Sons/); assert.match(sent[0].content.html, /opaque-token/); assert.doesNotMatch(JSON.stringify(sent[0].data), /opaque-token|invitation_url/); assert.deepEqual(Object.keys(sent[0].data).sort(), ["company_id", "expires_at", "invitation_id"]); }
  }
});

test("optional Resend provider maps rendered content and stable native notification ID to the official API", async () => {
  const original = globalThis.fetch, calls: any[] = [];
  globalThis.fetch = async (url: any, init: any) => { calls.push({ url, init }); return new Response('{"id":"resend-one"}', { status: 200 }); };
  try {
    const provider = new ResendNotificationProvider({}, { api_key: "private-key", from: "Merchant <merchant@example.test>" });
    const notification = { id: "noti_123", from: "Cloud <cloud@example.test>", channel: "email", to: "member@example.test", template: "legacy-template", content: { subject: "Invitation", html: "<p>Hello</p>" } };
    assert.deepEqual(await provider.send(notification), { id: "resend-one" }); await provider.send(notification);
    assert.equal(calls[0].url, "https://api.resend.com/emails"); assert.equal(calls[0].init.headers["Idempotency-Key"], "noti_123"); assert.equal(calls[1].init.headers["Idempotency-Key"], "noti_123");
    assert.deepEqual(JSON.parse(calls[0].init.body), { from: "Merchant <merchant@example.test>", to: ["member@example.test"], subject: "Invitation", html: "<p>Hello</p>" });
    assert.ok(calls[0].init.signal instanceof AbortSignal);
    globalThis.fetch = async () => new Response("secret-provider-body private-key", { status: 401 });
    await assert.rejects(provider.send(notification), error => { assert.doesNotMatch(String(error), /secret-provider-body|private-key|member@example/); return true; });
    globalThis.fetch = async () => { throw Error("private-key transport secret"); };
    await assert.rejects(provider.send(notification), error => { assert.doesNotMatch(String(error), /private-key|transport secret/); return true; });
    await assert.rejects(provider.send({ ...notification, id: undefined } as any), /notification ID/);
    await assert.rejects(provider.send({ ...notification, content: undefined }), /rendered content/);
    await assert.rejects(provider.send({ ...notification, content: { subject: "Injected\r\nBcc: other", html: "<p>Hello</p>" } }), /rendered content/);
  } finally { globalThis.fetch = original; }
});

test("Cloud sender is explicit, validated, and does not use Resend credentials implicitly", () => {
  assert.equal(invitationEmailFrom({}), undefined);
  assert.equal(invitationEmailFrom({ RESEND_FROM_EMAIL: "resend@example.test" }), undefined);
  assert.equal(invitationEmailFrom({ MANTA_EMAIL_FROM: "Shop <shop@example.test>" }), "Shop <shop@example.test>");
  for (const from of ["bad", " shop@example.test", "shop@example.test\r\nBcc: other@example.test", "https://example.test", "a, b <x@example.test>", "sender@example.test;other@example.test", "Shop\u2028Name <x@example.test>"])
    assert.throws(() => invitationEmailFrom({ MANTA_EMAIL_FROM: from }), /MANTA_EMAIL_FROM/);
});

test("native invitation carries the explicit verified Cloud sender", async (t) => {
  const previous = process.env.MANTA_EMAIL_FROM;
  t.after(() => { if (previous === undefined) delete process.env.MANTA_EMAIL_FROM; else process.env.MANTA_EMAIL_FROM = previous; });
  process.env.MANTA_EMAIL_FROM = "Sender <sender@example.test>";
  const row = { id: "inv", company_id: "company", email: "member@example.test", expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() };
  let notification: any;
  const service = { listAdmissionSettings: async () => [{ enabled: true, accept_url: "https://shop.example/accept" }], retrieveCompany: async () => ({ name: "Company" }), recordInvitationDeliveryAtomic: async () => ({ applied: true, invitation: row }) };
  await deliverCompanyInvitation({ scope: { resolve: (name: string) => name === "b2b_core" ? service : { createNotifications: async (input: any) => { notification = input; } } } } as any, { invitation: row, token: "opaque-fixture" });
  assert.equal(notification.from, "Sender <sender@example.test>");
  assert.match(notification.content.html, /opaque-fixture/);
});

test("invalid invitation sender stays pending with a manual link and a specific safe failure code", async (t) => {
  const previous = process.env.MANTA_EMAIL_FROM;
  t.after(() => { if (previous === undefined) delete process.env.MANTA_EMAIL_FROM; else process.env.MANTA_EMAIL_FROM = previous; });
  process.env.MANTA_EMAIL_FROM = "invalid-sender\r\nprivate-configuration";
  const token = "opaque-sender-failure";
  const row = { id: "inv", company_id: "company", email: "member@example.test", status: "pending", expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() };
  let providerCalls = 0, persisted: any;
  const service = {
    listAdmissionSettings: async () => [{ enabled: true, accept_url: "https://shop.example/accept" }],
    retrieveCompany: async () => ({ name: "Company" }),
    recordInvitationDeliveryAtomic: async (_id: string, _hash: string, delivery: any) => {
      persisted = { ...delivery }; return { applied: true, invitation: { ...row, ...delivery } };
    },
  };
  const req: any = { scope: { resolve: (name: string) => name === "b2b_core" ? service : { createNotifications: async () => { providerCalls++; } } } };
  const result = await deliverCompanyInvitation(req, { invitation: row, token });
  assert.equal(result.invitation.status, "pending");
  assert.equal(result.invitation.delivery_status, "failed");
  assert.equal(result.invitation.delivery_error, "sender_configuration_invalid");
  assert.equal(new URL(result.invitation_url).searchParams.get("token"), token);
  assert.equal(providerCalls, 0);
  assert.deepEqual(persisted, { delivery_status: "failed", delivery_error: "sender_configuration_invalid" });
  assert.doesNotMatch(JSON.stringify(persisted), /opaque-sender-failure|shop\.example|private-configuration|invalid-sender/);
});

test("lookup and render preparation failures preserve the invitation without blaming the provider", async (t) => {
  const previous = process.env.MANTA_EMAIL_FROM;
  t.after(() => { if (previous === undefined) delete process.env.MANTA_EMAIL_FROM; else process.env.MANTA_EMAIL_FROM = previous; });
  delete process.env.MANTA_EMAIL_FROM;
  for (const stage of ["company-lookup", "render-input", "notification-lookup"]) {
    const token = "opaque-preparation-failure", rawFailure = "private lookup shop.example opaque-preparation-failure";
    const row = { id: "inv", company_id: "company", email: "member@example.test", status: "pending", expires_at: stage === "render-input" ? "not-a-date" : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() };
    let providerCalls = 0, persisted: any;
    const service = {
      listAdmissionSettings: async () => [{ enabled: true, accept_url: "https://shop.example/accept" }],
      retrieveCompany: async () => { if (stage === "company-lookup") throw Error(rawFailure); return { name: "Company" }; },
      recordInvitationDeliveryAtomic: async (_id: string, _hash: string, delivery: any) => {
        persisted = { ...delivery }; return { applied: true, invitation: { ...row, ...delivery } };
      },
    };
    const req: any = { scope: { resolve: (name: string) => {
      if (name === "b2b_core") return service;
      if (stage === "notification-lookup") throw Error(rawFailure);
      return { createNotifications: async () => { providerCalls++; } };
    } } };
    const result = await deliverCompanyInvitation(req, { invitation: row, token });
    assert.equal(result.invitation.status, "pending", stage);
    assert.equal(new URL(result.invitation_url).searchParams.get("token"), token, stage);
    assert.equal(providerCalls, 0, stage);
    assert.deepEqual(persisted, { delivery_status: "failed", delivery_error: "notification_preparation_failed" }, stage);
    assert.doesNotMatch(JSON.stringify(persisted), /private lookup|opaque-preparation-failure|shop\.example/);
  }
});

test("only a native notification call failure is classified as a provider failure", async (t) => {
  const previous = process.env.MANTA_EMAIL_FROM;
  t.after(() => { if (previous === undefined) delete process.env.MANTA_EMAIL_FROM; else process.env.MANTA_EMAIL_FROM = previous; });
  delete process.env.MANTA_EMAIL_FROM;
  const row = { id: "inv", company_id: "company", email: "member@example.test", status: "pending", expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() };
  let providerCalls = 0, persisted: any;
  const service = {
    listAdmissionSettings: async () => [{ enabled: true, accept_url: "https://shop.example/accept" }],
    retrieveCompany: async () => ({ name: "Company" }),
    recordInvitationDeliveryAtomic: async (_id: string, _hash: string, delivery: any) => {
      persisted = { ...delivery }; return { applied: true, invitation: { ...row, ...delivery } };
    },
  };
  const req: any = { scope: { resolve: (name: string) => name === "b2b_core" ? service : { createNotifications: async () => { providerCalls++; throw Error("private native-provider-error opaque-provider-failure"); } } } };
  const result = await deliverCompanyInvitation(req, { invitation: row, token: "opaque-provider-failure" });
  assert.equal(providerCalls, 1);
  assert.equal(result.invitation.status, "pending");
  assert.equal(new URL(result.invitation_url).searchParams.get("token"), "opaque-provider-failure");
  assert.deepEqual(persisted, { delivery_status: "failed", delivery_error: "notification_provider_failed" });
  assert.doesNotMatch(JSON.stringify(persisted), /private|native-provider-error|opaque-provider-failure/);
});
