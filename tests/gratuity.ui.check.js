// Browser checks for the gratuity page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/gratuity.ui.check.js)
// Opens the page at several screen sizes, fills the form, checks results, errors, layout and console.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'uae-gratuity-calculator', 'index.html');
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
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(SITE);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    const t = (sel) => page.textContent(sel);
    const submit = () => page.click('button[type=submit]');

    check(!(await overflow()), `${s.name}: no horizontal scroll on load`);
    check(await page.isVisible('#empty'), `${s.name}: empty state shown`);
    await page.screenshot({ path: path.join(SHOTS, `g-${s.name}-1-empty.png`) });

    // Empty submit
    await submit();
    check((await t('#start-error')).includes('Enter the date you started'), `${s.name}: empty start rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'start'), `${s.name}: focus moved to start`);

    // Last day before start
    await page.fill('#start', '2020-01-01');
    await page.fill('#last', '2019-06-01');
    await page.fill('#basic', '8000');
    await submit();
    check((await t('#last-error')).includes('on or after'), `${s.name}: last day before start rejected`);

    // Bad salary
    await page.fill('#last', '2024-12-31');
    await page.fill('#basic', '8k');
    await submit();
    check((await t('#basic-error')).includes('numbers only'), `${s.name}: bad salary rejected`);
    check(await page.isVisible('#empty'), `${s.name}: no stale result after error`);

    // Khaleej Times example: 12,000 for 8 years = 78,000
    await page.fill('#start', '2017-01-01');
    await page.fill('#basic', '12,000');
    await submit();
    check(await page.isVisible('#filled'), `${s.name}: result shown`);
    check((await t('#r-total')) === '78,000.00', `${s.name}: 12,000 x 8 years = 78,000.00 (got ${await t('#r-total')})`);
    check((await t('#r-first')) === '42,000.00' && (await t('#r-later')) === '36,000.00', `${s.name}: breakdown 42,000 + 36,000`);
    check((await t('#r-service')) === '8 years', `${s.name}: service 8 years (got ${await t('#r-service')})`);
    check((await t('#r-daily')) === 'AED 400.00', `${s.name}: daily wage 400`);
    check(await page.isHidden('#row-cap'), `${s.name}: cap row hidden when not capped`);
    check(!(await page.isVisible('#basic-error')), `${s.name}: error cleared after valid input`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `g-${s.name}-2-result.png`) });
    await page.screenshot({ path: path.join(SHOTS, `g-${s.name}-2-page.png`), fullPage: true });

    // Under 5 years hides the "after 5" row
    await page.fill('#start', '2021-01-01');
    await page.fill('#basic', '8000');
    await submit();
    check((await t('#r-total')) === '22,400.00', `${s.name}: 8,000 x 4 years = 22,400.00`);
    check(await page.isHidden('#row-later'), `${s.name}: "after 5 years" row hidden under 5 years`);

    // Cap
    await page.fill('#start', '1990-01-01');
    await page.fill('#last', '2019-12-31');
    await page.fill('#basic', '10000');
    await submit();
    check((await t('#r-total')) === '240,000.00', `${s.name}: 30 years capped at 240,000.00`);
    check(await page.isVisible('#row-cap'), `${s.name}: cap row shown`);
    check((await t('#r-status')).includes('legal maximum'), `${s.name}: cap message`);

    // Under one year, via unpaid days
    await page.fill('#start', '2024-01-01');
    await page.fill('#last', '2024-12-31');
    await page.click('.more summary');
    await page.fill('#unpaid', '10');
    await submit();
    check((await t('#r-total')) === '0.00', `${s.name}: under a year after unpaid days = 0.00`);
    check((await t('#r-status')).startsWith('Not eligible'), `${s.name}: not-eligible message`);
    check(await page.isHidden('#r-table'), `${s.name}: breakdown hidden when not eligible`);
    check((await t('#r-unpaid')) === '10 days', `${s.name}: unpaid days shown`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `g-${s.name}-3-not-eligible.png`) });

    // Bad unpaid value opens the details and shows error
    await page.fill('#unpaid', '2.5');
    await submit();
    check((await t('#unpaid-error')).includes('whole number'), `${s.name}: decimal unpaid days rejected`);

    // Reset
    await page.click('button[type=reset]');
    check(await page.isVisible('#empty'), `${s.name}: reset returns to empty state`);

    // Enter key submits
    await page.fill('#start', '2015-06-10');
    await page.fill('#last', '2022-06-09');
    await page.fill('#basic', '7000');
    await page.press('#basic', 'Enter');
    check((await t('#r-total')) === '38,500.00', `${s.name}: Enter submits, 7,000 x 7 years = 38,500.00`);

    if (s.mobile) {
      const small = await page.evaluate(() => [...document.querySelectorAll('button, summary, input')]
        .filter((el) => el.offsetParent !== null)
        .filter((el) => el.getBoundingClientRect().height < 44)
        .map((el) => el.tagName + '#' + el.id));
      check(small.length === 0, `${s.name}: all visible controls >= 44px tall ${small.join(' ')}`);
    }
    check(errors.length === 0, `${s.name}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // Home page links to the new tool
  const p = await browser.newPage();
  await p.goto(SITE.replace('uae-gratuity-calculator/index.html', 'index.html'));
  check(await p.isVisible('a[href="uae-gratuity-calculator/"]'), 'age page links to gratuity calculator');
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll gratuity UI checks passed');
  process.exit(failures ? 1 : 0);
})();
