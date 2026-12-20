// Browser checks for the home loan page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/mortgage.ui.check.js)
// Opens the page at several screen sizes, types values, checks results, errors, layout and console.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'uae-home-loan-calculator', 'index.html');
const SHOTS = path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const sizes = [
  { name: 'phone-360', width: 360, height: 740, mobile: true },
  { name: 'phone-412', width: 412, height: 915, mobile: true },
  { name: 'tablet-768', width: 768, height: 1024, mobile: true },
  { name: 'desktop-1366', width: 1366, height: 768, mobile: false },
];
let failures = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failures++; };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  for (const s of sizes) {
    const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, isMobile: s.mobile, hasTouch: s.mobile, timezoneId: 'Asia/Dubai', locale: 'en-AE' });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(SITE);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    const t = (sel) => page.textContent(sel);

    check(!(await overflow()), `${s.name}: no horizontal scroll on load`);
    check(await page.isVisible('#empty'), `${s.name}: empty state shown`);
    await page.screenshot({ path: path.join(SHOTS, `h-${s.name}-1-empty.png`) });

    // Empty submit
    await page.click('#go');
    check((await t('#price-error')).includes('property price'), `${s.name}: empty price rejected`);
    check((await t('#income-error')).includes('monthly income'), `${s.name}: empty income rejected`);
    check((await t('#rate-error')).includes('percentage'), `${s.name}: empty rate rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'price'), `${s.name}: focus moved to first error`);

    // Worked example from the page
    await page.fill('#price', '1,500,000');
    await page.fill('#income', '30,000');
    await page.fill('#rate', '4.5');
    check(await page.isVisible('#filled'), `${s.name}: result appears while typing`);
    check((await t('#r-cash')) === '419,190.00', `${s.name}: cash needed 419,190.00 (got ${await t('#r-cash')})`);
    check((await t('#r-loan')) === 'AED 1,200,000.00', `${s.name}: max loan 1,200,000 (got ${await t('#r-loan')})`);
    check((await t('#r-emi')) === 'AED 6,669.99', `${s.name}: EMI 6,669.99 (got ${await t('#r-emi')})`);
    check((await t('#r-dbr')) === '22.2%', `${s.name}: DBR 22.2% (got ${await t('#r-dbr')})`);
    check((await t('#r-status')).includes('80% loan-to-value'), `${s.name}: status names the binding limit`);
    check((await page.textContent('.limits tr.binding th')) === 'Loan-to-value', `${s.name}: binding row highlighted`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.screenshot({ path: path.join(SHOTS, `h-${s.name}-2-page.png`), fullPage: true });
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `h-${s.name}-3-result.png`) });

    // Switch residency and home type
    await page.click('label:has(input[name=home][value=second])');
    check((await t('#r-loan')) === 'AED 900,000.00', `${s.name}: second home 60% (got ${await t('#r-loan')})`);
    await page.click('label:has(input[name=residency][value=national])');
    check((await t('#r-loan')) === 'AED 975,000.00', `${s.name}: national second home 65% (got ${await t('#r-loan')})`);
    await page.click('label:has(input[name=stage][value=offplan])');
    check((await t('#r-loan')) === 'AED 750,000.00', `${s.name}: off-plan 50%`);
    check((await t('#r-warn')).includes('Off-plan'), `${s.name}: off-plan warning`);
    await page.click('label:has(input[name=stage][value=ready])');
    await page.click('label:has(input[name=home][value=first])');
    await page.click('label:has(input[name=residency][value=expat])');

    // Optional fields: loan too high, then cash, then age
    await page.click('#more summary');
    await page.fill('#loan', '1,300,000');
    await page.click('#go');
    check((await t('#loan-error')).includes('AED 1,200,000'), `${s.name}: loan above the maximum refused`);
    await page.fill('#loan', '0');
    check((await t('#r-status')).includes('Cash purchase'), `${s.name}: cash purchase`);
    await page.fill('#loan', '');
    await page.fill('#age', '45');
    check((await t('#r-warn')).includes('You would be 70'), `${s.name}: age warning`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with options open`);

    // Debt burden binds
    await page.fill('#age', '');
    await page.fill('#income', '10,000');
    await page.fill('#debts', '5,000');
    check((await t('#r-status')).includes('cannot add a home loan'), `${s.name}: no room left in the 50% ratio`);

    // Years over 25
    await page.fill('#debts', '');
    await page.fill('#years', '30');
    await page.click('#go');
    check((await t('#years-error')).includes('at most 25 years'), `${s.name}: 30 years rejected`);

    // Copy
    await page.fill('#years', '25');
    await page.fill('#income', '30,000');
    await page.click('#copy');
    await page.waitForFunction(() => document.getElementById('copy-msg').textContent !== '', null, { timeout: 3000 }).catch(() => {});
    const msg = await t('#copy-msg');
    check(msg === 'Copied.' || msg.startsWith('Could not copy'), `${s.name}: copy gives feedback (${msg})`);

    // Reset
    await page.click('button[type=reset]');
    await page.waitForTimeout(50);
    check(await page.isVisible('#empty'), `${s.name}: reset shows empty state`);

    check(errors.length === 0, `${s.name}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(failures ? `${failures} check(s) failed` : 'All browser checks passed');
  process.exit(failures ? 1 : 0);
})();
