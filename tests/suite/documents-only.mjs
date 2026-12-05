import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { standaloneDocuments } from './documents-and-guards.mjs';
// No import from Core, negotiation engine, facade, or their source tree.
const [fixturePath, receiptPath] = process.argv.slice(2);
assert.ok(fixturePath && receiptPath, 'Usage: documents-only.mjs fixture.json receipt.json');
const fixture = JSON.parse(readFileSync(fixturePath));
const base = process.env.SUITE_BASE_URL || 'http://127.0.0.1:9978';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const receipt = { composition: 'documents-only', checks: [], scenarios: [], status: 'running' };
const save = () => writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
async function http(method, path, body, token, expected = 200, extra = {}, binary = false) {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const bytes = Buffer.from(await response.arrayBuffer());
  receipt.checks.push({ method, path, status: response.status, expected }); save();
  assert.ok([expected].flat().includes(response.status), `${path}: ${response.status} ${bytes.toString().slice(0, 200)}`);
  if (binary) return { bytes, headers: response.headers };
  try { return JSON.parse(bytes); } catch { return { text: bytes.toString().slice(0, 300) }; }
}
try {
  const auth = await http('POST', '/auth/user/emailpass', { email:fixture.merchant.email, password:fixture.merchant.password });
  const s = { merchant: auth.token, http, admin: (path, method = 'GET', body, expected = 200) => http(method, path, body, auth.token, expected),
    scenario: async (name, fn) => { await fn(); receipt.scenarios.push({ name, status: 'passed' }); save(); } };
  await standaloneDocuments(s);
  receipt.status = 'passed';
} catch (error) { receipt.status = 'failed'; receipt.error = error.stack; throw error; }
finally { save(); }
