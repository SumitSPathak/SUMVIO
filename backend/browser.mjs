import { chromium } from 'playwright';
import dotenv from 'dotenv';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
const env = dotenv.parse((await import('node:fs')).readFileSync('.env.local'));
const url = new URL(env.TEST_DATABASE_URL);
if (url.host !== '127.0.0.1:55438' || url.pathname !== '/sumvio_test' || url.search)
  throw Error('Test database required');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
process.env.FRONTEND_URL = 'http://127.0.0.1:5198';
const { app } = await import('./dist/app.js');
const host = express();
host.use('/api', (req, res, next) => {
  req.url = '/api' + req.url;
  app(req, res, next);
});
host.use(express.static('frontend/dist'));
host.get('*', (req, res) => res.sendFile(resolve('frontend/dist/index.html')));
const server = host.listen(5198, '127.0.0.1');
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.name));
  page.on('response', (r) => {
    if (r.url().includes('/api/')) console.log(new URL(r.url()).pathname, r.status());
  });
  const email = randomUUID() + '@example.invalid',
    pwd = randomUUID() + 'A2!';
  await page.goto(process.env.FRONTEND_URL + '/register', { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('Enter your full name').fill('Browser Test');
  for (const route of ['/login', '/dashboard']) {
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill(pwd);
    await page.locator('form button.btn-primary').click();
    await page.waitForURL('**' + route, { waitUntil: 'domcontentloaded' });
  }
  await page.getByText('Open or manage').click();
  const advance = () => page.getByRole('button', { name: 'Continue', exact: true }).click();
  const back = () => page.getByRole('button', { name: 'Back', exact: true }).click();
  async function additional(name) {
    await page.locator('.products a').first().click();
    await page.getByRole('button', { name }).click();
    await advance();
    await page.getByText('STEP 2 / 5').waitFor();
    await back();
    await page.locator('.opening-grid [aria-pressed=true]').waitFor();
    await advance();
    await page.getByText('STEP 2 / 5').waitFor();
    await advance();
    await page.getByRole('checkbox').check();
    await page.getByText('Confirm and open').click();
    await page.waitForURL('**/dashboard?tab=Accounts');
  }
  await additional(/Student/);
  await page.getByText('STUDENT · ACTIVE').waitFor();
  await page.setViewportSize({ width: 390, height: 850 });
  if (await page.evaluate(() => document.documentElement.scrollWidth > 390)) throw Error('Mobile overflow');
  await page.setViewportSize({ width: 1300, height: 850 });
  await page.getByText('Overview', { exact: true }).first().click();
  await page.locator('.action-grid button').filter({ hasText: 'Deposit' }).click();
  await page.locator('.modal input[type=number]').fill('125.35');
  await page.getByText('Confirm deposit', { exact: true }).click();
  await page.locator('.primary-metric strong').filter({ hasText: '125.35' }).waitFor();
  for (const label of ['CSV statement', 'PDF statement']) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByText(label).click()]);
    if (await download.failure()) throw Error('Download failed');
    console.log(label, 'downloaded');
  }
  const accounts = page.locator('.dash-content select').first();
  const target = await accounts.locator('option').filter({ hasText: 'SAVINGS' }).innerText();
  const number = target.match(/SV[A-Z0-9]{14}/)?.[0];
  if (!number) throw Error('Missing destination');
  await page.locator('.action-grid button').filter({ hasText: 'Bank Transfer' }).click();
  await page.locator('.modal select').selectOption('NEFT');
  await page.getByPlaceholder('Enter SUMVIO account number').fill(number);
  await page.locator('.modal input[type=number]').fill('20.15');
  await page.locator('.modal form button.btn-primary').click();
  await page.locator('.confirm-modal button.btn-primary').click();
  await page.locator('.transaction-name').filter({ hasText: 'NEFT to' }).first().waitFor();
  const destination = await accounts.locator('option').filter({ hasText: 'SAVINGS' }).getAttribute('value');
  await accounts.selectOption(destination);
  await page.locator('.transaction-name').filter({ hasText: 'NEFT from' }).first().waitFor();
  await page.locator('.account-row').filter({ hasText: 'SAVINGS' }).filter({ hasText: '20.15' }).waitFor();
  await page.locator('.account-row').filter({ hasText: 'STUDENT' }).filter({ hasText: '105.20' }).waitFor();
  console.log('NEFT balances and both entries verified');
  await page.getByRole('button', { name: 'Deposits', exact: true }).click();
  for (const kind of ['FD', 'RD']) {
    await page.getByRole('button', { name: kind === 'FD' ? 'Fixed deposit' : 'Recurring deposit' }).click();
    await page.getByLabel(kind === 'FD' ? 'Principal (INR)' : 'Monthly installment (INR)').fill('5');
    await page.getByLabel('Tenure in months').fill('6');
    if (kind === 'RD') await page.getByText('Authorize monthly simulated debits').click();
    await page.getByText('Calculate maturity').click();
    await page.getByText('Confirm ' + kind, { exact: false }).click();
    const card = page.locator('.vault-card').filter({ hasText: kind + ' /' });
    await card.waitFor();
    const [certificate] = await Promise.all([
      page.waitForEvent('download'),
      card.getByText(kind + ' certificate').click(),
    ]);
    if ((await certificate.failure()) || !certificate.suggestedFilename().endsWith('.pdf'))
      throw Error('Certificate failed');
    await card.locator('summary').filter({ hasText: 'Receipts' }).click();
    const [receipt] = await Promise.all([
      page.waitForEvent('download'),
      card.locator('details[open] button').first().click(),
    ]);
    if (await receipt.failure()) throw Error('Receipt failed');
    console.log(kind, 'booked, certificate and receipt downloaded');
  }
  await page.setViewportSize({ width: 390, height: 850 });
  if (await page.evaluate(() => document.documentElement.scrollWidth > 390))
    throw Error('Deposit dashboard overflow');
  await page.setViewportSize({ width: 1280, height: 850 });

  await page.locator('.logout-link').click();
  await page.waitForURL('**/login', { waitUntil: 'domcontentloaded' });
  if (errors.length) throw Error('Browser errors ' + errors.join(','));
  await page.getByRole('link', { name: 'Open New Account' }).click();
  await page.waitForURL('**/open-account');
  await page.getByRole('button', { name: /Current/ }).click();
  await advance();
  await page.getByLabel('Full name').waitFor();
  await page.reload();
  await page.waitForURL('**/open-account');
  await back();
  await page.waitForURL('**/login');
  await page.goto(process.env.FRONTEND_URL, { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Open New Account' }).click();
  await page.setViewportSize({ width: 390, height: 850 });

  await page.getByRole('button', { name: /Current/ }).click();
  if ((await page.locator('.opening-grid button').count()) !== 11) throw Error('Missing products');
  if (await page.evaluate(() => document.documentElement.scrollWidth > 390)) throw Error('Catalog overflow');
  await advance();
  await page.getByLabel('Full name').fill('Demo Customer');
  await page.goBack();
  await page.locator('.opening-grid [aria-pressed=true]').waitFor();
  await advance();
  if ((await page.getByLabel('Full name').inputValue()) !== 'Demo Customer')
    throw Error('Back lost application data');
  const publicEmail = randomUUID() + '@example.invalid';
  await page.getByLabel('Simulator email').fill(publicEmail);
  await advance();
  const code = await page.locator('.sim-code').innerText();
  await page.getByLabel('Synthetic verification code').fill(code);
  await page.getByRole('button', { name: 'Verify code' }).click();
  await page.getByLabel('Nominee full name').fill('Demo Nominee');
  await advance();
  await page.getByLabel('New demo password').fill(pwd);
  await page.getByLabel('Confirm demo password').fill(pwd);
  await advance();
  await page.getByRole('checkbox').check();
  await page.getByText('Confirm and open').click();
  const opened = await page.locator('.sim-code').innerText();
  await page.waitForURL('**/dashboard', { waitUntil: 'domcontentloaded' });
  const options = page.locator('.dash-content select').first().locator('option');
  await options.filter({ hasText: 'CURRENT' }).waitFor({ state: 'attached' });
  if ((await options.count()) !== 1 || !(await options.first().innerText()).includes(opened))
    throw Error('Wrong initial account');
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.locator('.logout-link').click();
  await page.locator('input[type=email]').fill(publicEmail);
  await page.locator('input[type=password]').fill(pwd);
  await page.locator('form button.btn-primary').click();
  await page.waitForURL('**/dashboard', { waitUntil: 'domcontentloaded' });
  await options.filter({ hasText: 'CURRENT' }).waitFor({ state: 'attached' });
  await page.getByText('Open or manage').click();
  await additional(/Business/);
  await options.filter({ hasText: 'BUSINESS' }).waitFor({ state: 'attached' });
  if ((await options.count()) !== 2) throw Error('Additional account count mismatch');
  if (errors.length) throw Error('Browser errors ' + errors.join(','));
  console.log('Mobile opening, authenticated redirect, account number and repeat login verified');
  console.log('browser passed');
} finally {
  await browser?.close();
  server.close();
}
