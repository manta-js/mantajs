import assert from 'node:assert/strict';
import { suiteClient } from './client.mjs';
const [fixture, receipt, composition] = process.argv.slice(2);
assert.ok(['quotation-only', 'sales-only', 'suite'].includes(composition), 'Explicit facade composition required');
const s = await suiteClient(fixture, receipt);
try {
  await s.admin('/admin/b2b/quote-settings', 'POST', { merchant_initiated:true, customer_initiated:true });
  const settings = (await s.admin('/admin/b2b/quote-settings')).quote_settings;
  assert.equal(settings.customer_initiated, composition !== 'sales-only');
  assert.equal(settings.merchant_initiated, composition !== 'quotation-only');
  const publishedSettings = (await s.store('/store/b2b/quote-settings')).quote_settings;
  assert.deepEqual(publishedSettings, settings);
  s.receipt.composition = composition;
  s.receipt.status = 'passed';
} catch (error) { s.receipt.status = 'failed'; s.receipt.error = error.stack; throw error; }
finally { s.save(); }
