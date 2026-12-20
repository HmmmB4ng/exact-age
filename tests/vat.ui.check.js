// Browser checks for the VAT page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/vat.ui.check.js)
// Opens the page at several screen sizes, types amounts, checks results, errors, layout and console.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'uae-vat-calculator', 'index.html');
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
    check((await t('#amount-label')) === 'Price before VAT (AED)', `${s.name}: add mode label`);
    await page.screenshot({ path: path.join(SHOTS, `v-${s.name}-1-empty.png`) });

    // Empty submit
    await submit();
    check((await t('#amount-error')).includes('Enter an amount'), `${s.name}: empty amount rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'amount'), `${s.name}: focus moved to amount`);
    check((await page.getAttribute('#amount', 'aria-invalid')) === 'true', `${s.name}: aria-invalid set`);

    // Live result while typing
    await page.fill('#amount', '1,250');
    check(await page.isVisible('#filled'), `${s.name}: result appears while typing`);
    check(!(await page.isVisible('#amount-error')), `${s.name}: error cleared after valid input`);
    check((await t('#r-big')) === '1,312.50', `${s.name}: 1,250 + VAT = 1,312.50 (got ${await t('#r-big')})`);
    check((await t('#r-vat')) === '62.50', `${s.name}: VAT 62.50`);
    check((await t('#r-net')) === '1,250.00', `${s.name}: net 1,250.00`);
    check((await t('#r-vat-how')).includes('× 5%'), `${s.name}: add formula shown`);
    check(await page.isHidden('#r-note'), `${s.name}: no note for standard rate`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `v-${s.name}-2-result.png`) });
    await page.screenshot({ path: path.join(SHOTS, `v-${s.name}-2-page.png`), fullPage: true });

    // Bad input on submit, no stale result
    await page.fill('#amount', '1,2');
    check(await page.isVisible('#empty'), `${s.name}: invalid typing hides old result`);
    check(!(await page.isVisible('#amount-error')), `${s.name}: no error shown while typing`);
    await submit();
    check((await t('#amount-error')).includes('dot for decimals'), `${s.name}: 1,2 rejected on submit`);
    await page.fill('#amount', '10.555');
    await page.press('#amount', 'Enter');
    check((await t('#amount-error')).includes('2 decimal'), `${s.name}: Enter submits, 3 decimals rejected`);
    await page.fill('#amount', '-5');
    await submit();
    check((await t('#amount-error')).includes('zero or more'), `${s.name}: negative rejected`);

    // Remove mode keeps the amount and recalculates
    await page.fill('#amount', '100');
    await page.click('text=Remove VAT');
    check((await t('#amount-label')) === 'Price including VAT (AED)', `${s.name}: remove mode label`);
    check((await t('#r-label')) === 'Price before VAT', `${s.name}: remove result label`);
    check((await t('#r-big')) === '95.24' && (await t('#r-vat')) === '4.76', `${s.name}: VAT in 100 = 4.76, net 95.24 (got ${await t('#r-big')} / ${await t('#r-vat')})`);
    check((await t('#r-vat-how')).includes('× 5 ÷ 105'), `${s.name}: remove formula shown`);
    await page.fill('#amount', '1050');
    check((await t('#r-big')) === '1,000.00' && (await t('#r-vat')) === '50.00', `${s.name}: 1,050 incl. = 1,000 + 50`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `v-${s.name}-3-remove.png`) });

    // Zero-rated and exempt
    await page.selectOption('#treatment', 'zero');
    check((await t('#r-vat')) === '0.00' && (await t('#r-big')) === '1,050.00', `${s.name}: zero-rated = no VAT`);
    check(await page.isVisible('#r-note') && (await t('#r-note')).includes('reclaim'), `${s.name}: zero-rated note`);
    check((await t('#r-vat-name')) === 'VAT 0%', `${s.name}: VAT 0% label`);
    await page.selectOption('#treatment', 'exempt');
    check((await t('#r-vat-name')) === 'VAT (exempt)' && (await t('#r-note')).includes('cannot reclaim'), `${s.name}: exempt label and note`);
    await page.selectOption('#treatment', 'standard');

    // Copy button
    await page.click('#copy');
    await page.waitForTimeout(100);
    const msg = await t('#copy-msg');
    check(msg === 'Copied.' || msg.startsWith('Could not copy'), `${s.name}: copy gives feedback (${msg})`);
    if (msg === 'Copied.') {
      const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
      check(clip.includes('Total including VAT: AED 1,050.00'), `${s.name}: copied text correct`);
    }

    // Reset
    await page.click('button[type=reset]');
    await page.waitForTimeout(50);
    check(await page.isVisible('#empty'), `${s.name}: reset returns to empty state`);
    check((await page.inputValue('#amount')) === '', `${s.name}: reset clears amount`);
    check((await t('#amount-label')) === 'Price before VAT (AED)', `${s.name}: reset goes back to add mode`);

    if (s.mobile) {
      const small = await page.evaluate(() => [...document.querySelectorAll('button, summary, select, input:not([type=radio]), .seg label')]
        .filter((el) => el.offsetParent !== null)
        .filter((el) => el.getBoundingClientRect().height < 44)
        .map((el) => el.tagName + '#' + el.id));
      check(small.length === 0, `${s.name}: all visible controls >= 44px tall ${small.join(' ')}`);
    }
    check(errors.length === 0, `${s.name}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // Other pages link to the new tool
  const p = await browser.newPage();
  const base = SITE.replace('uae-vat-calculator/index.html', '');
  await p.goto(base + 'index.html');
  check(await p.isVisible('a[href="uae-vat-calculator/"]'), 'age page links to VAT calculator');
  for (const other of ['uae-gratuity-calculator', 'uae-working-days-calculator']) {
    await p.goto(base + other + '/index.html');
    check((await p.locator('a[href="../uae-vat-calculator/"]').count()) === 2, `${other} links to VAT calculator (tools strip + footer)`);
  }
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll VAT UI checks passed');
  process.exit(failures ? 1 : 0);
})();
