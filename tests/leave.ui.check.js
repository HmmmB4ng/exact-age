// Browser checks for the leave salary page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/leave.ui.check.js)
// Opens the page at several screen sizes, types values, checks results, errors, layout and console.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'uae-leave-salary-calculator', 'index.html');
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
    const submit = () => page.click('#go');

    check(!(await overflow()), `${s.name}: no horizontal scroll on load`);
    check(await page.isVisible('#empty'), `${s.name}: empty state shown`);
    await page.screenshot({ path: path.join(SHOTS, `l-${s.name}-1-empty.png`) });

    // Empty submit
    await submit();
    check((await t('#start-error')).includes('started work'), `${s.name}: empty start rejected`);
    check((await t('#basic-error')).includes('basic salary'), `${s.name}: empty salary rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'start'), `${s.name}: focus moved to first error`);

    // Worked example
    await page.fill('#start', '2023-01-01');
    await page.fill('#last', '2026-06-30');
    await page.fill('#basic', '6,000');
    check(await page.isVisible('#filled'), `${s.name}: result appears while typing`);
    check((await t('#r-total')) === '21,000.00', `${s.name}: 105 days, none taken = 21,000.00 (got ${await t('#r-total')})`);
    await page.fill('#taken', '75');
    check((await t('#r-total')) === '6,000.00', `${s.name}: 75 taken = 6,000.00 (got ${await t('#r-total')})`);
    check((await t('#r-balance')) === '30 days', `${s.name}: balance 30 days`);
    check((await t('#r-service')) === '3 years, 6 months', `${s.name}: service text (got ${await t('#r-service')})`);
    check((await t('#r-rows')).includes('3 years \u00d7 30 + 6 \u00d7 2.5'), `${s.name}: earned sum shown`);
    check((await page.locator('#r-rows tr').count()) === 4, `${s.name}: 4 breakdown rows`);
    check(await page.isHidden('#r-warn'), `${s.name}: no warning for 30 days`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `l-${s.name}-2-result.png`) });
    await page.screenshot({ path: path.join(SHOTS, `l-${s.name}-2-page.png`), fullPage: true });

    // Copy
    await page.click('#copy');
    await page.waitForTimeout(150);
    const msg = await t('#copy-msg');
    check(msg === 'Copied.' || msg.startsWith('Could not copy'), `${s.name}: copy gives feedback (${msg})`);

    // Large balance warning
    await page.fill('#taken', '20');
    check(await page.isVisible('#r-warn') && (await t('#r-warn')).includes('15 days'), `${s.name}: carry-forward warning above 30 days`);

    // Under 6 months
    await page.fill('#start', '2026-03-01');
    await page.fill('#last', '2026-07-15');
    await page.fill('#taken', '');
    check((await t('#r-total')) === '0.00' && (await t('#r-status')).includes('6 months'), `${s.name}: under 6 months = 0 with reason`);
    await page.screenshot({ path: path.join(SHOTS, `l-${s.name}-3-under6.png`) });

    // Too many days taken: no stale result, error on submit
    await page.fill('#start', '2024-01-01');
    await page.fill('#last', '2025-12-31');
    await page.fill('#taken', '61');
    check(await page.isVisible('#empty'), `${s.name}: invalid input hides old result`);
    await page.press('#taken', 'Enter');
    check((await t('#taken-error')).includes('more than the 60 days'), `${s.name}: Enter submits, 61 of 60 days rejected`);
    await page.fill('#taken', '60');
    check((await t('#r-total')) === '0.00' && await page.isVisible('#filled'), `${s.name}: valid again after fix`);

    // Use today
    await page.click('#use-today');
    const today = await page.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    check((await page.inputValue('#last')) === today, `${s.name}: Use today fills the date`);

    // Clear
    await page.click('button[type=reset]');
    await page.waitForTimeout(50);
    check(await page.isVisible('#empty') && (await page.inputValue('#basic')) === '', `${s.name}: Clear resets`);

    // Links
    const hrefs = await page.$$eval('a', (as) => as.map((a) => a.getAttribute('href')));
    for (const h of ['../uae-gratuity-calculator/', '../uae-working-days-calculator/', '../uae-vat-calculator/', '../uae-overtime-calculator/', '../', '../privacy.html']) {
      check(hrefs.includes(h), `${s.name}: links to ${h}`);
    }
    check(errors.length === 0, `${s.name}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
