import { chromium } from 'playwright';
import fs from 'fs';

const raw = fs.readFileSync('.env.local', 'utf8');
const PW = (raw.match(/# TEST_PATIENT_PASSWORD=(.*)/) || [])[1].trim();
const EMAIL = 'patient@luceat.test';
const BASE = 'http://localhost:3000';
const OUT = 'screenshots';

const PAGES = [
  ['03-home',          '/my'],
  ['04-book',          '/my/book'],
  ['05-appointments',  '/my/appointments'],
  ['06-record',        '/my/record'],
  ['07-plan',          '/my/plan'],
  ['08-invoices',      '/my/invoices'],
  ['09-more',          '/my/more'],
  ['10-clinic',        '/my/clinic'],
  ['11-profile',       '/my/profile'],
  ['12-notifications', '/my/notifications'],
  ['13-learn',         '/my/learn'],
  ['14-assistant',     '/my/assistant'],
];

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  locale: 'ar-EG',
});
const page = await ctx.newPage();

async function shot(name) {
  // The dev overlay's badge sits exactly where the tab bar is, and a
  // screenshot of the design should not be a screenshot of Next.js.
  await page.addStyleTag({
    content: 'nextjs-portal,[data-next-badge-root],#__next-build-watcher{display:none!important}',
  }).catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  // Dev mode compiles a route on first request, so wait for real text
  // rather than a guessed delay -- that is what gave a blank first try.
  await page.waitForFunction(() => document.body.innerText.trim().length > 40, null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('✔', name);
}

// 1. signed out
await page.goto(`${BASE}/my`, { waitUntil: 'networkidle' });
await shot('01-sign-in');

// 2. create-account view
const make = page.getByRole('button', { name: /اعمل واحد/ });
if (await make.count()) { await make.first().click(); await shot('02-sign-up'); }

// sign in
await page.goto(`${BASE}/my`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('input', { state: 'attached', timeout: 90000 });
await page.waitForTimeout(2000);
const inputs = page.locator('input');
await inputs.nth(0).fill(EMAIL);
await inputs.nth(1).fill(PW);
await page.locator('button[type="submit"]').click();
await page.waitForTimeout(6000);

for (const [name, path] of PAGES) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await shot(name);
}

await browser.close();
console.log('done');
