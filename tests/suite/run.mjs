import { suiteClient } from './client.mjs';
import { cartAndOffers } from './cart-and-offers.mjs';
import { offerDocuments, workflowGuards, globalAuthorization, revokedDownload, standaloneDocuments, freezePublishedDocument, assertFrozenPrivateRevision } from './documents-and-guards.mjs';
import { purchaseMinimums } from './purchase-minimums.mjs';
const fixture = process.argv[2]; const receipt = process.argv[3];
if (!fixture || !receipt) throw Error('Usage: node tests/suite/run.mjs <synthetic-fixture.json> <receipt.json>');
const s = await suiteClient(fixture, receipt);
try {
  s.onFirstPublication = () => freezePublishedDocument(s);
  s.onPrivateRevision = () => assertFrozenPrivateRevision(s);
  s.beforeAcceptance = () => offerDocuments(s);
  const failures = [];
  for (const [name, run] of Object.entries({ workflowGuards, standaloneDocuments, purchaseMinimums, cartAndOffers, globalAuthorization, revokedDownload })) {
    try { await run(s); } catch (error) {
      failures.push(error);
      s.receipt.scenarios.push({ name, status: 'failed', error: error.stack }); s.save();
    }
  }
  if (failures.length) throw new AggregateError(failures, `${failures.length} suite scenario groups failed`);
  s.receipt.status = 'passed';
} catch (error) {
  s.receipt.status = 'failed'; s.receipt.error = error.stack; throw error;
} finally { s.receipt.finished_at = new Date().toISOString(); s.save(); }
