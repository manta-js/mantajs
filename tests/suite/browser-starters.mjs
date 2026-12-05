import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createNativeDraft } from './browser-ui.mjs';

// One generated, independently installed starter per invocation. The orchestration
// supplies the exact manifest and private local fixture, never public credentials.
const [configPath, evidencePath] = process.argv.slice(2);
assert.ok(configPath && evidencePath, 'Usage: browser-starters.mjs config.json evidence-dir');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const fixture = JSON.parse(readFileSync(config.fixture, 'utf8'));
const profiles = JSON.parse(readFileSync(new URL('../../starters/profiles.json', import.meta.url)));
const profile = profiles.find(p => p.id === config.profile);
const companyId = fixture.company_ids[config.profile === 'complete-commerce' ? 'B' : 'A'];
const otherCompanyId = fixture.company_ids[config.profile === 'complete-commerce' ? 'A' : 'B'];
assert.ok(profile, 'Known generated starter required');
assert.ok(['native', 'manta'].includes(config.admin_flavor));
for (const target of [config.backend_url, config.storefront_url]) {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(target).hostname), 'Loopback synthetic target required');
}
assert.ok(config.source_sha && config.archives?.length, 'Exact archive provenance required');
mkdirSync(evidencePath, { recursive: true });
const receipt = { status: 'running', profile: profile.id, admin_flavor: config.admin_flavor,
  source_sha: config.source_sha, starter_source_sha: config.starter_source_sha || config.source_sha, archives: config.archives, started_at: new Date().toISOString(),
  boundary: 'Generated real source storefront, actual native Admin or Manta; manual test payment provider. Browser performs login, checkout and draft writes. Native API reads verify persistence and isolation; no intercepted business responses.',
  scenarios: [], console_errors: [], failed_requests: [] };
const save = () => writeFileSync(resolve(evidencePath, 'BROWSER_STARTER.json'), JSON.stringify(receipt, null, 2));
const pass = name => { receipt.scenarios.push({ name, status: 'passed' }); save(); };
const { chromium } = createRequire(process.env.SUITE_PLAYWRIGHT_PACKAGE)('@playwright/test');
const browser = await chromium.launch({ executablePath: process.env.SUITE_CHROMIUM, args: ['--no-sandbox'] });
let page;
const observedPage = async () => {
  const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  p.setDefaultTimeout(30000);
  p.on('pageerror', e => { receipt.console_errors.push(e.message); save(); });
  p.on('requestfailed', r => { receipt.failed_requests.push({ url: new URL(r.url()).pathname, error: r.failure()?.errorText }); save(); });
  return p;
};
let merchantToken;
async function api(path, token = merchantToken) {
  const response = await fetch(config.backend_url + path, { headers: {
    authorization: `Bearer ${token}`, 'x-publishable-api-key': fixture.publishable_key,
  }});
  const data = await response.json();
  assert.equal(response.status, 200, path + ': ' + JSON.stringify(data));
  return data;
}
async function checkout(context) {
  await page.locator('#context').selectOption(context);
  if (profile.professional && context !== 'personal') {
    await page.locator('[data-reference]').first().waitFor();
    pass('Professional Company catalogue and public reference conditions visible');
  }
  await page.getByRole('button', { name: 'Ajouter au panier', exact: true }).first().click();
  await page.locator('#checkout').waitFor();
  const phone = page.locator('#checkout input[name=delivery_phone]');
  if (await phone.count()) await phone.fill('+33100000000');
  await page.getByRole('button', { name: 'Calculer la livraison', exact: true }).click();
  await page.locator('#shipping-option').waitFor();
  await page.screenshot({ path: resolve(evidencePath, context === 'personal' ? 'personal-cart.png' : 'company-cart.png') });
  const completed = page.waitForResponse(r => r.request().method() === 'POST' && /\/carts\/[^/]+\/complete$/.test(new URL(r.url()).pathname));
  await page.getByRole('button', { name: 'Confirmer la commande de test', exact: true }).click();
  const response = await completed;
  assert.equal(response.status(), 200);
  const result = await response.json();
  assert.ok(result.order?.id, 'Real native order required');
  await page.getByText(/Commande n° .*enregistrée/).waitFor();
  await page.reload();
  await page.locator('.history .orders article').first().waitFor();
  await page.locator('.history .orders article').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(evidencePath, context === 'personal' ? 'personal-order.png' : 'company-order.png') });
  pass(`${context === 'personal' ? 'Personal' : 'Company'} checkout completed through UI and order visible after reload`);
  return result.order.id;
}
try {
  page = await observedPage();
  await page.goto(config.storefront_url);
  await page.waitForLoadState('networkidle');
  await page.getByRole('heading', { name: profile.title, exact: true }).waitFor();
  if (profile.private) {
    await page.getByText('Connectez vous avec un compte rattaché à une entreprise agréée pour accéder au catalogue et aux tarifs.', { exact: true }).waitFor();
    assert.equal(await page.locator('[data-add]').count(), 0);
    pass('Private catalogue hidden before customer login');
  }
  await page.locator('#login input[name=email]').fill(fixture.alice.email);
  await page.locator('#login input[name=password]').fill(fixture.alice.password);
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await page.getByRole('button', { name: 'Déconnexion', exact: true }).waitFor();
  pass('Customer native authentication performed through login form');
  const companyOrder = await checkout(companyId);
  // The seed contract enables personal commerce for public non-automatic profiles.
  let personalOrder;
  if (!profile.private && !profile.automatic) personalOrder = await checkout('personal');
  else receipt.scenarios.push({ name: 'Personal checkout', status: 'not-applicable', reason: 'Private or automatic-company starter contract' });
  await page.close();
  page = await observedPage();
  await page.goto(config.storefront_url);
  await page.waitForLoadState('networkidle');
  const outsiderAuth = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/auth/customer/emailpass'));
  await page.locator('#login input[name=email]').fill(config.outsider.email);
  await page.locator('#login input[name=password]').fill(config.outsider.password);
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  const outsiderResponse = await outsiderAuth;
  assert.equal(outsiderResponse.status(), 200);
  assert.equal(outsiderResponse.request().postDataJSON().email, config.outsider.email, 'Submitted login belongs to actual outsider');
  const outsiderToken = (await outsiderResponse.json()).token;
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Déconnexion', exact: true }).waitFor();
  assert.equal(await page.locator('#context option[value="' + companyId + '"]').count(), 0);
  const deniedPath = `/store/b2b/companies/${companyId}/orders`;
  const denied = await fetch(config.backend_url + deniedPath, { headers: { authorization: `Bearer ${outsiderToken}`, 'x-publishable-api-key': fixture.publishable_key } });
  assert.equal(denied.status, 403, 'Outsider denied direct Company Orders read');
  receipt.acl_denial = { path: deniedPath, status: denied.status };
  await page.screenshot({ path: resolve(evidencePath, 'outsider-company-access-denied.png') });
  pass('Outsider authenticates through UI, cannot select Company and is denied its Orders by identifier');
  await page.close();
  page = await observedPage();
  const auth = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/auth/user/emailpass');
  await page.goto(config.backend_url + '/app/login');
  await page.locator('input[name=email]').fill(config.merchant.email);
  await page.locator('input[type=password]').fill(config.merchant.password);
  await page.getByRole('button', { name: /Continue|Log in|Sign in/i }).click();
  merchantToken = (await (await auth).json()).token;
  assert.ok(merchantToken, 'Actual native login response must provide merchant token');
  await page.waitForURL(u => !u.pathname.endsWith('/login'));
  pass('Merchant native authentication performed through login form');
  const companyOrders = (await api(`/admin/b2b/companies/${companyId}/orders`)).orders;
  assert.ok(companyOrders.some(o => o.id === companyOrder));
  if (personalOrder) assert.ok(!companyOrders.some(o => o.id === personalOrder));
  const otherOrders = (await api(`/admin/b2b/companies/${otherCompanyId}/orders`)).orders;
  assert.ok(!otherOrders.some(o => o.id === companyOrder));
  receipt.company_order_id = companyOrder;
  receipt.personal_order_id = personalOrder;
  pass('Persisted Company order is isolated from other Company and personal order');
  for (const [route, heading] of [['b2b/carts', 'Carts'], ['b2b/draft-orders', 'Draft Orders'], ['b2b/orders', /^(B2B orders|Orders)$/i], ['b2b/companies', 'Companies']]) {
    await page.goto(config.backend_url + '/app/' + route);
    await page.getByRole('heading', { name: heading, exact: true }).first().waitFor();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: resolve(evidencePath, route.replaceAll('/', '-') + '.png') });
    pass('Actual Admin page ' + route);
  }
  await createNativeDraft(page, config.backend_url, { admin: api }, receipt, save);
  await page.screenshot({ path: resolve(evidencePath, 'native-draft-created-edited.png') });
  if (config.admin_flavor === 'manta') {
    await page.goto(config.backend_url + '/app/settings/commerce');
    await page.getByRole('radio', { name: profile.commerce_mode === 'mixed' ? 'B2C and B2B' : 'B2B only', exact: true }).waitFor();
    assert.equal(await page.getByRole('radio', { name: profile.commerce_mode === 'mixed' ? 'B2C and B2B' : 'B2B only', exact: true }).isChecked(), true);
    await page.goto(config.backend_url + '/app/orders');
    if (profile.commerce_mode === 'b2b_only') await page.waitForURL(u => u.pathname === '/app/b2b/orders');
    else assert.equal(new URL(page.url()).pathname, '/app/orders');
    await page.waitForLoadState('networkidle');
    const menu = page.locator('aside').first();
    await menu.locator('a[href="/app/b2b/orders"]').first().waitFor();
    assert.ok(await menu.locator('a[href="/app/b2b/orders"]').count(), 'Company Orders menu required');
    assert.equal(await menu.locator('a[href="/app/orders"]').count() > 0, profile.commerce_mode === 'mixed', 'Personal Orders menu matches commerce preset');
    writeFileSync(resolve(evidencePath, 'MENU_ARIA.txt'), await menu.ariaSnapshot());
    await page.screenshot({ path: resolve(evidencePath, 'commerce-mode-menu.png') });
    pass('Manta preset commerce mode and native Orders routing match generated profile');
  }
  assert.deepEqual(receipt.console_errors, [], 'Uncaught browser errors');
  receipt.status = 'passed';
} catch (error) {
  receipt.status = 'failed'; receipt.failure = error.stack;
  if (page && !page.isClosed()) {
    await page.screenshot({ path: resolve(evidencePath, 'FAILED.png') });
    writeFileSync(resolve(evidencePath, 'FAILED_ARIA.txt'), await page.locator('body').ariaSnapshot());
  }
  throw error;
} finally {
  receipt.finished_at = new Date().toISOString(); save(); await browser.close();
}
