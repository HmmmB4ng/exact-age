// Browser checks for the zakat page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/zakat.ui.check.js)
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'uae-zakat-calculator', 'index.html');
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
    check((await t('.disclaimer')).includes('not a fatwa'), `${s.name}: not-a-fatwa notice visible`);
    await page.screenshot({ path: path.join(SHOTS, `z-${s.name}-1-empty.png`) });

    // Empty submit
    await page.click('#go');
    check((await t('#goldPrice-error')).includes('24K gold'), `${s.name}: empty gold price rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'goldPrice'), `${s.name}: focus moved to first error`);
    await page.fill('#goldPrice', '500');
    await page.click('#go');
    check((await t('#cash-error')).includes('at least one thing'), `${s.name}: nothing owned rejected`);

    // Worked example
    await page.fill('#cash', '50,000');
    await page.fill('#g21', '40');
    check(await page.isVisible('#filled'), `${s.name}: result appears while typing`);
    await page.click('#more summary');
    await page.fill('#debts', '5,000');
    check((await t('#r-total')) === '1,562.50', `${s.name}: zakat 1,562.50 (got ${await t('#r-total')})`);
    check((await t('#r-net')) === 'AED 62,500.00', `${s.name}: zakatable 62,500`);
    check((await t('#r-nisab')) === 'AED 42,500.00', `${s.name}: nisab 42,500`);
    check((await t('#b-rows')).includes('40 g × 21/24 × AED 500.00'), `${s.name}: gold row explains karat`);
    check((await t('#r-status')).includes('zakat of 2.5% is due'), `${s.name}: due status`);
    check(!(await page.isVisible('#r-compare')), `${s.name}: no comparison when above nisab and no silver price`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.screenshot({ path: path.join(SHOTS, `z-${s.name}-2-page.png`), fullPage: true });
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `z-${s.name}-3-result.png`) });

    // Hawl not passed
    await page.click('label:has(input[name=hawl][value=no])');
    check((await t('#r-label')).includes('when your year is complete'), `${s.name}: not-yet label`);
    await page.click('label:has(input[name=hawl][value=yes])');

    // Worn jewellery needs a choice
    await page.fill('#worn', '50');
    await page.click('#go');
    check((await t('#wornRule-error')).includes('Scholars differ'), `${s.name}: worn jewellery choice required`);
    await page.click('label:has(input[name=wornRule][value=count])');
    // 62,500 + 21,875 = 84,375 -> 2,109.38
    check((await t('#r-total')) === '2,109.38', `${s.name}: counted jewellery 2,109.38 (got ${await t('#r-total')})`);
    await page.click('label:has(input[name=wornRule][value=exempt])');
    check((await t('#r-total')) === '1,562.50', `${s.name}: exempt jewellery back to 1,562.50`);
    check((await t('#r-warn')).includes('would add AED 546.88'), `${s.name}: jewellery difference shown`);
    await page.fill('#worn', '');

    // Below nisab and silver comparison
    await page.fill('#g21', '');
    await page.fill('#debts', '');
    await page.fill('#cash', '30000');
    check((await t('#r-total')) === '0.00', `${s.name}: below nisab -> 0`);
    check((await t('#r-status')).includes('Below the nisab'), `${s.name}: below nisab status`);
    await page.fill('#silverPrice', '6');
    check((await t('#r-compare')).includes('zakat would be AED 750.00'), `${s.name}: silver comparison 750`);
    await page.click('label:has(input[name=standard][value=silver])');
    check((await t('#r-total')) === '750.00', `${s.name}: silver standard 750 (got ${await t('#r-total')})`);
    check((await t('#r-compare')).includes('no zakat would be due'), `${s.name}: gold comparison not due`);
    await page.click('label:has(input[name=standard][value=gold])');

    // Validation
    await page.fill('#g22', '1.234');
    await page.click('#go');
    check((await t('#g22-error')).includes('2 decimal'), `${s.name}: 3-decimal grams rejected`);
    await page.fill('#g22', '');
    check(!(await overflow()), `${s.name}: no horizontal scroll with options open`);

    // Copy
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
