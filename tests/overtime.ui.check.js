// Browser checks for the overtime page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/overtime.ui.check.js)
// Opens the page at several screen sizes, types values, checks results, errors, layout and console.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'uae-overtime-calculator', 'index.html');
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
    await page.screenshot({ path: path.join(SHOTS, `o-${s.name}-1-empty.png`) });

    // Empty submit
    await submit();
    check((await t('#basic-error')).includes('monthly basic salary'), `${s.name}: empty salary rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'basic'), `${s.name}: focus moved to salary`);
    check((await page.getAttribute('#basic', 'aria-invalid')) === 'true', `${s.name}: aria-invalid set`);

    // Salary but no hours
    await page.fill('#basic', '4,800');
    await submit();
    check((await t('#day-hours-error')).includes('overtime hours'), `${s.name}: no hours asks for hours`);

    // Live result while typing
    await page.fill('#day-hours', '10');
    check(await page.isVisible('#filled'), `${s.name}: result appears while typing`);
    check(!(await page.isVisible('#day-hours-error')), `${s.name}: error cleared after valid input`);
    check((await t('#r-total')) === '250.00', `${s.name}: 10 h on 4,800 = 250.00 (got ${await t('#r-total')})`);
    check((await t('#r-hourly')) === 'AED 20.00' && (await t('#r-daily')) === 'AED 160.00', `${s.name}: hourly 20, daily 160`);
    await page.fill('#night-hours', '4');
    check((await t('#r-total')) === '370.00', `${s.name}: + 4 night h = 370.00 (got ${await t('#r-total')})`);
    check((await t('#r-rows')).includes('Night overtime, +50%'), `${s.name}: night row shown`);
    await page.check('#shift');
    check((await t('#r-total')) === '350.00', `${s.name}: shift worker night at 25% = 350.00 (got ${await t('#r-total')})`);
    await page.uncheck('#shift');

    // Rest days and holidays in the optional section
    await page.click('#days-more summary');
    await page.fill('#rest-days', '1');
    await page.fill('#holiday-days', '2');
    check((await t('#r-total')) === '1,090.00', `${s.name}: full example = 1,090.00 (got ${await t('#r-total')})`);
    check((await page.locator('#r-rows tr').count()) === 4, `${s.name}: 4 breakdown rows`);
    check((await t('#r-sum')) === '1,090.00', `${s.name}: table total matches`);
    check(await page.isHidden('#r-warn'), `${s.name}: no limit warning at 14 h`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `o-${s.name}-2-result.png`) });
    await page.screenshot({ path: path.join(SHOTS, `o-${s.name}-2-page.png`), fullPage: true });

    // Copy
    await page.click('#copy');
    await page.waitForTimeout(150);
    const msg = await t('#copy-msg');
    check(msg === 'Copied.' || msg.startsWith('Could not copy'), `${s.name}: copy gives feedback (${msg})`);

    // Over the limit warning
    await page.fill('#day-hours', '70');
    check(await page.isVisible('#r-warn'), `${s.name}: warning above 62 hours`);

    // Bad input: no stale result, errors on submit, details opened for day errors
    await page.fill('#day-hours', '7:10');
    check(await page.isVisible('#empty'), `${s.name}: invalid typing hides old result`);
    await submit();
    check((await t('#day-hours-error')).includes('steps of 3'), `${s.name}: 7:10 rejected`);
    await page.fill('#day-hours', '7:30');
    await page.fill('#rest-days', '1.5');
    await page.click('#days-more summary'); // close it
    await page.press('#basic', 'Enter');
    check((await t('#rest-days-error')).includes('whole days'), `${s.name}: Enter submits, 1.5 days rejected`);
    check(await page.evaluate(() => document.getElementById('days-more').open && document.activeElement.id === 'rest-days'), `${s.name}: optional section reopened and focused`);
    await page.fill('#rest-days', '');
    check((await t('#r-total')) !== '' && await page.isVisible('#filled'), `${s.name}: valid again after fix`);

    // Clear
    await page.click('button[type=reset]');
    await page.waitForTimeout(50);
    check(await page.isVisible('#empty') && (await page.inputValue('#basic')) === '', `${s.name}: Clear resets`);

    // Links
    const hrefs = await page.$$eval('a', (as) => as.map((a) => a.getAttribute('href')));
    for (const h of ['../uae-gratuity-calculator/', '../uae-working-days-calculator/', '../uae-vat-calculator/', '../', '../privacy.html']) {
      check(hrefs.includes(h), `${s.name}: links to ${h}`);
    }
    check(errors.length === 0, `${s.name}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
