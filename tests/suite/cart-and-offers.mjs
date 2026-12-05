import assert from 'node:assert/strict';
export async function cartAndOffers(s) {
  const { admin, store, cart, draft, carts, scoped, publicPath, fixture, c, scenario } = s;
  await admin('/admin/b2b/quote-settings', 'POST', { merchant_initiated: true, customer_initiated: true });
  await scenario('Core cart copy/transfer persists idempotent preparation journal', async () => {
    for (const mode of ['copy', 'transfer']) {
      const source = await cart();
      const list = await admin(`/admin/b2b/carts?company_id=${c}`);
      assert.ok(list.carts.some(row => row.id === source.id));
      const before = (await admin(`/admin/b2b/carts/${source.id}`)).cart;
      const body = { mode, idempotency_key: `suite-${mode}-${source.id}` };
      const first = await admin(`/admin/b2b/carts/${source.id}/draft`, 'POST', body, 201);
      const replay = await admin(`/admin/b2b/carts/${source.id}/draft`, 'POST', body, 201);
      assert.equal(first.draft_order_id, replay.draft_order_id);
      assert.equal(first.preparation.id, replay.preparation.id);
      assert.equal(first.preparation.state, 'ready');
      const journal = await admin(`/admin/b2b/carts/${source.id}/draft-preparations`);
      assert.equal(journal.preparations.filter(row => row.id === first.preparation.id).length, 1);
      const prepared = (await admin(`/admin/b2b/draft-orders/${first.draft_order_id}`)).draft_order;
      assert.equal(prepared.items[0].quantity, before.items[0].quantity);
      if (mode === 'copy') {
        const after = (await admin(`/admin/b2b/carts/${source.id}`)).cart;
        assert.deepEqual(after.purchase_state, before.purchase_state);
        await store(`${carts}/${source.id}/line-items`, 'POST', { variant_id: fixture.variant_id, quantity: 1 });
      } else {
        await store(`${carts}/${source.id}/line-items`, 'POST', { variant_id: fixture.variant_id, quantity: 1 }, 409);
      }
    }
  });
  await scenario('Sales native Draft private/public revision preserves same accepted Order', async () => {
    let native = await draft(0.001, false);
    await admin(`/admin/b2b/draft-orders/${native.id}/proposal`, 'POST', { draft_version: native.version }, 400);
    const privateOffer = (await admin(`/admin/b2b/draft-orders/${native.id}/proposal`)).proposition;
    assert.ok(privateOffer.id); s.offerId = privateOffer.id; s.orderId = native.id;
    await store(publicPath(s.offerId), 'GET', undefined, 404);
    await admin(`${scoped(s.offerId)}/documents`, 'POST', { format: 'pdf', locale: 'en' }, [400, 409]);
    await admin(`/admin/b2b/draft-orders/${native.id}`, 'POST', { email: 'synthetic-sales@example.test', shipping_phone: '+33100000000' });
    native = (await admin(`/admin/b2b/draft-orders/${native.id}`)).draft_order;
    const published = (await admin(`/admin/b2b/draft-orders/${native.id}/proposal`, 'POST', { revision: privateOffer.revision, draft_version: native.version })).proposition;
    assert.equal(published.id, s.offerId); assert.equal(published.status, 'published');
    const first = (await store(publicPath(s.offerId))).proposition;
    s.firstPublic = first;
    if (s.onFirstPublication) await s.onFirstPublication();
    const path = `/admin/b2b/negotiations/${s.offerId}/native/draft-orders/${native.id}`;
    const revision = await admin(path, 'POST', { email: 'revision-private@example.test' }, 200, { 'x-b2b-proposition-revision': '1' });
    assert.equal(revision.proposition_revision, 2);
    const during = (await store(publicPath(s.offerId))).proposition;
    assert.equal(during.revision_in_progress, true);
    assert.equal(during.draft_order.email, first.draft_order.email);
    if (s.onPrivateRevision) await s.onPrivateRevision();
    await store(`${publicPath(s.offerId)}/confirm`, 'POST', { revision: 2 }, 400);
    await admin(`${scoped(s.offerId)}/publish`, 'POST', { revision: 2 });
    const second = (await store(publicPath(s.offerId))).proposition;
    assert.equal(second.draft_order.email, 'revision-private@example.test');
    // Documents must be asserted against the published snapshot before conversion.
    if (s.beforeAcceptance) await s.beforeAcceptance();
    await s.writeMinimum('shop', 'default', '999999.001');
    const accepted = await store(`${publicPath(s.offerId)}/confirm`, 'POST', { revision: 2 });
    assert.equal(accepted.order.id, native.id); assert.equal(accepted.proposition.stage, 'ordered');
    const replay = await store(`${publicPath(s.offerId)}/confirm`, 'POST', { revision: 2 });
    assert.equal(replay.order.id, native.id);
    await s.writeMinimum('shop', 'default', '0');
  });
  await scenario('RFQ real cart message transfer hold and merchant publication', async () => {
    await admin('/admin/b2b/quote-settings', 'POST', { merchant_initiated: true, customer_initiated: true });
    const source = await cart(3);
    const preview = await store(`${carts}/${source.id}/transfer-preview`);
    assert.equal(preview.eligible, true, JSON.stringify(preview.blockers));
    const body = { cart_id: source.id, intent: 'quote', expected_fingerprint: preview.fingerprint, message: 'Synthetic RFQ from customer' };
    const path = `/store/b2b/companies/${c}/cart-transfers`;
    const extra = { 'Idempotency-Key': `suite-rfq-${source.id}` };
    let result = await s.http('POST', path, body, s.alice, [201, 202], extra);
    for (let i = 0; result.transfer.status === 'processing' && i < 20; i++) {
      await new Promise(resolve => setTimeout(resolve, 250)); result = await store(`${path}/${result.transfer.id}`);
    }
    assert.equal(result.transfer.status, 'completed');
    assert.equal(result.source_cart.purchase_state, 'transferred');
    assert.equal(result.proposition.origin, 'customer');
    assert.equal(result.proposition.messages[0].text, body.message);
    const replay = await s.http('POST', path, body, s.alice, 200, extra);
    assert.equal(replay.proposition.id, result.proposition.id);
    await store(`${carts}/${source.id}/line-items`, 'POST', { variant_id: fixture.variant_id, quantity: 1 }, 409);
    const id = result.proposition.id;
    await admin(`${scoped(id)}/publish`, 'POST', { revision: result.proposition.revision });
    assert.equal((await store(publicPath(id))).proposition.status, 'published');
  });
}
