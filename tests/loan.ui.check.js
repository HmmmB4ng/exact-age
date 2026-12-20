// Browser checks for the loan EMI page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/loan.ui.check.js)
// Opens the page at several screen sizes, types values, checks results, errors, layout and console.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'uae-loan-emi-calculator', 'index.html');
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
    await page.screenshot({ path: path.join(SHOTS, `e-${s.name}-1-empty.png`) });

    // Empty submit
    await page.click('#go');
    check((await t('#amount-error')).includes('loan amount'), `${s.name}: empty amount rejected`);
    check((await t('#rate-error')).includes('interest rate'), `${s.name}: empty rate rejected`);
    check((await t('#months-error')).includes('months'), `${s.name}: empty months rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'amount'), `${s.name}: focus moved to first error`);

    // Bank KFS example, reducing
    await page.fill('#amount', '100,000');
    await page.fill('#rate', '5.99');
    await page.fill('#months', '48');
    check(await page.isVisible('#filled'), `${s.name}: result appears while typing`);
    check((await t('#r-emi')) === '2,348.04', `${s.name}: EMI 2,348.04 (got ${await t('#r-emi')})`);
    check((await t('#r-other')) === '3.18%', `${s.name}: equivalent flat 3.18% (got ${await t('#r-other')})`);
    check((await t('#r-apr')).startsWith('5.99%'), `${s.name}: APR = rate with no fee`);

    // Switch to flat: same numbers mean a different loan
    await page.click('label:has(input[name=type][value=flat])');
    await page.fill('#rate', '3.177');
    check((await t('#r-other')) === '5.99%', `${s.name}: 3.177% flat = 5.99% reducing (got ${await t('#r-other')})`);
    check((await t('#r-interest')) === 'AED 12,708.00', `${s.name}: flat interest 12,708.00 (got ${await t('#r-interest')})`);
    check((await t('#r-status')).includes('3.177% flat costs the same as 5.99%'), `${s.name}: flat status line`);
    check((await t('#r-rows')).includes('\u00d7 3.177% \u00d7 4 yr'), `${s.name}: flat sum shown`);

    // Optional fields
    await page.click('#more summary');
    await page.fill('#fee', '1.05%');
    await page.fill('#salary', '12,000');
    await page.fill('#settleAfter', '24');
    check((await t('#r-apr')) === '6.54%' || (await t('#r-apr')) === '6.53%', `${s.name}: APR with fee (got ${await t('#r-apr')})`);
    check(await page.isVisible('#r-settle'), `${s.name}: settlement shown`);
    check((await t('#s-rows')).includes('1% of the balance') && (await t('#s-rows')).includes('You save'), `${s.name}: settlement rows`);
    check((await t('#r-rows')).includes('Share of salary'), `${s.name}: salary share row`);
    check(await page.isHidden('#r-warn'), `${s.name}: no warning at 19.6% of salary`);
    await page.click('.schedule summary');
    check((await page.locator('#sched-rows tr').count()) === 48, `${s.name}: 48 schedule rows`);
    check(!(await overflow()), `${s.name}: no horizontal page scroll with schedule open`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `e-${s.name}-2-result.png`) });
    await page.screenshot({ path: path.join(SHOTS, `e-${s.name}-2-page.png`), fullPage: true });
    await page.click('.schedule summary');

    // Copy
    await page.click('#copy');
    await page.waitForTimeout(150);
    const msg = await t('#copy-msg');
    check(msg === 'Copied.' || msg.startsWith('Could not copy'), `${s.name}: copy gives feedback (${msg})`);

    // Warnings
    await page.fill('#salary', '3,000');
    await page.fill('#months', '60');
    const w = await t('#r-warn');
    check(w.includes('48 months') && w.includes('50%') && w.includes('20 times'), `${s.name}: three warnings`);
    await page.click('label:has(input[name=kind][value=car])');
    check(!(await t('#r-warn')).includes('48 months') && !(await t('#r-warn')).includes('20 times'), `${s.name}: car loan drops personal-loan warnings`);
    await page.screenshot({ path: path.join(SHOTS, `e-${s.name}-3-warn.png`) });

    // Invalid: no stale result, error on Enter
    await page.fill('#months', '72');
    check(await page.isVisible('#empty'), `${s.name}: invalid input hides old result`);
    await page.press('#months', 'Enter');
    check((await t('#months-error')).includes('60 months or fewer'), `${s.name}: Enter submits, 72 months rejected`);
    await page.fill('#months', '48');
    await page.fill('#settleAfter', '48');
    await page.press('#settleAfter', 'Enter');
    check((await t('#settleAfter-error')).includes('1 to 47'), `${s.name}: settle after last payment rejected`);
    await page.fill('#settleAfter', '');
    check(await page.isVisible('#filled'), `${s.name}: valid again after fix`);

    // Clear
    await page.click('button[type=reset]');
    await page.waitForTimeout(50);
    check(await page.isVisible('#empty') && (await page.inputValue('#amount')) === '', `${s.name}: Clear resets`);

    const hrefs = await page.$$eval('a', (as) => as.map((a) => a.getAttribute('href')));
    for (const h of ['../uae-gratuity-calculator/', '../uae-working-days-calculator/', '../uae-vat-calculator/', '../uae-overtime-calculator/', '../uae-leave-salary-calculator/', '../', '../privacy.html']) {
      check(hrefs.includes(h), `${s.name}: links to ${h}`);
    }
    check(errors.length === 0, `${s.name}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
