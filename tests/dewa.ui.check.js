// Browser checks for the DEWA bill page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/dewa.ui.check.js)
// Opens the page at several screen sizes, types values, checks results, errors, layout and console.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'dubai-dewa-bill-calculator', 'index.html');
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
    await page.screenshot({ path: path.join(SHOTS, `d-${s.name}-1-empty.png`) });

    // Empty submit
    await page.click('#go');
    check((await t('#kwh-error')).includes('kWh'), `${s.name}: empty kWh rejected`);
    check((await t('#water-error')).includes('cubic metres'), `${s.name}: empty water rejected`);
    check((await t('#rent-error')).includes('yearly rent'), `${s.name}: empty rent rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'kwh'), `${s.name}: focus moved to first error`);

    // Worked example on the page
    await page.fill('#kwh', '2,400');
    await page.fill('#water', '30');
    await page.fill('#rent', '60,000');
    check(await page.isVisible('#filled'), `${s.name}: result appears while typing`);
    check((await t('#r-total')) === '1,424.95', `${s.name}: total 1,424.95 (got ${await t('#r-total')})`);
    check((await t('#r-elec')) === 'AED 721.00', `${s.name}: electricity 721.00 (got ${await t('#r-elec')})`);
    check((await t('#r-water')) === 'AED 272.30', `${s.name}: water 272.30 (got ${await t('#r-water')})`);
    check((await t('#r-housing')) === 'AED 250.00', `${s.name}: housing fee 250.00`);
    check((await t('#b-rows')).includes('2,000 kWh × 23 fils + 400 kWh × 28 fils'), `${s.name}: slab breakdown text`);
    check((await t('#r-status')).includes('28-fils electricity band; 1,600 kWh more'), `${s.name}: next-band hint`);
    const barSum = await page.evaluate(() => [...document.querySelectorAll('#r-bar span')].reduce((a, e) => a + parseFloat(e.style.width), 0));
    check(Math.abs(barSum - 100) < 0.1, `${s.name}: bar parts add to 100% (${barSum})`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.screenshot({ path: path.join(SHOTS, `d-${s.name}-2-page.png`), fullPage: true });
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `d-${s.name}-3-result.png`) });

    // No housing fee hides the rent field
    await page.click('label:has(input[name=housing][value=none])');
    check(!(await page.isVisible('#rent')), `${s.name}: rent hidden when no housing fee`);
    check((await t('#r-total')) === '1,174.95', `${s.name}: total without housing fee (got ${await t('#r-total')})`);
    await page.click('label:has(input[name=housing][value=owner])');
    check((await t('#rent-label')).includes('rental value'), `${s.name}: owner label`);
    check((await t('#r-warn')).includes('rental value'), `${s.name}: owner warning`);
    await page.click('label:has(input[name=housing][value=tenant])');

    // Options: 2027 sewerage, other rates, meter, validation
    await page.click('#more summary');
    await page.click('label:has(input[name=year][value="2027"])');
    check((await t('#b-rows')).includes('2.8 fils a gallon'), `${s.name}: 2027 sewerage rate`);
    check((await t('#r-total')) === '1,477.74', `${s.name}: 2027 total 1,477.74 (got ${await t('#r-total')})`);
    await page.click('label:has(input[name=year][value="2026"])');
    await page.selectOption('#emeter', '3');
    check((await t('#r-total')) === '1,456.45', `${s.name}: type 3 meter adds 30 + VAT (got ${await t('#r-total')})`);
    await page.selectOption('#emeter', '1');
    await page.fill('#efuel', '9');
    await page.click('#go');
    check((await t('#efuel-error')).includes('too high'), `${s.name}: silly fuel surcharge rejected`);
    await page.fill('#efuel', '0.06');
    await page.fill('#kwh', '12.5');
    await page.click('#go');
    check((await t('#kwh-error')).includes('whole kWh'), `${s.name}: decimal kWh rejected`);
    await page.fill('#kwh', '2400');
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
