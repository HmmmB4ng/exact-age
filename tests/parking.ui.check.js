// Browser checks for the parking page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/parking.ui.check.js)
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'dubai-parking-fee-calculator', 'index.html');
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
    check((await page.inputValue('#start')).match(/^\d\d:[03]0$/) !== null, `${s.name}: start time prefilled with now (${await page.inputValue('#start')})`);
    check((await page.$$('#zone option')).length === 30, `${s.name}: 29 zones + placeholder in list`);
    await page.screenshot({ path: path.join(SHOTS, `p-${s.name}-1-empty.png`) });

    // Empty submit
    await page.click('#go');
    check((await t('#zone-error')).includes('zone code'), `${s.name}: missing zone rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'zone'), `${s.name}: focus moved to zone`);

    // Worked example: zone C, Tuesday-type day, 11 AM, 2 h
    await page.check('input[name="day"][value="weekday"]', { force: true });
    await page.selectOption('#zone', 'C');
    await page.fill('#start', '11:00');
    await page.selectOption('#duration', '120');
    check(await page.isVisible('#filled'), `${s.name}: result appears without pressing Calculate`);
    check((await t('#r-total')) === '5.25', `${s.name}: C 11 AM 2 h = 5.25 (got ${await t('#r-total')})`);
    check((await t('#b-rows')).includes('2 h ticket, non-peak rate'), `${s.name}: ticket explained`);
    check((await t('#r-zone')) === 'C', `${s.name}: zone shown`);

    // Peak, crossing 10 AM
    await page.fill('#start', '09:00');
    check((await t('#r-total')) === '8.40', `${s.name}: C 9 AM 2 h = 8.40`);
    check((await t('#r-status')).includes('AED 5.25 and AED 8.40'), `${s.name}: range shown when ticket crosses 10 AM`);
    check((await t('#r-status')).includes('peak-hour change'), `${s.name}: crossing explained`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.screenshot({ path: path.join(SHOTS, `p-${s.name}-2-page.png`), fullPage: true });
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `p-${s.name}-3-result.png`) });

    // Evening: part free
    await page.selectOption('#zone', 'A');
    await page.fill('#start', '21:00');
    await page.selectOption('#duration', '180');
    check((await t('#r-total')) === '4.20', `${s.name}: A 9 PM 3 h = 4.20`);
    check((await t('#r-free')) === '2 h', `${s.name}: 2 h free shown`);

    // Sunday free
    await page.click('label:has(input[name="day"][value="sunday"])');
    check((await t('#r-total')) === '0.00', `${s.name}: Sunday free`);
    check((await t('#r-status')).includes('Sundays'), `${s.name}: Sunday status`);
    check(await page.isHidden('#b-table'), `${s.name}: no ticket table when free`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `p-${s.name}-4-free.png`) });

    // Multi-storey on Sunday + weekly use
    await page.selectOption('#zone', 'MSCP');
    await page.fill('#start', '10:00');
    await page.selectOption('#duration', '120');
    check((await t('#r-total')) === '10.50', `${s.name}: multi-storey Sunday 2 h = 10.50`);
    await page.click('#more summary');
    await page.fill('#trips', '4');
    check((await t('#r-month')).includes('AED 182.00 a month'), `${s.name}: monthly cost (got ${await t('#r-month')})`);
    await page.fill('#trips', 'abc');
    await page.click('#go');
    check((await t('#trips-error')).includes('whole number'), `${s.name}: bad weekly number rejected`);
    await page.fill('#trips', '');

    // Event checkbox only for X
    check(await page.isDisabled('#event'), `${s.name}: event disabled outside zone X`);
    await page.selectOption('#zone', 'X');
    await page.click('label:has(input[name="day"][value="weekday"])');
    check(!(await page.isDisabled('#event')), `${s.name}: event enabled in zone X`);
    await page.check('#event');
    check((await t('#r-total')) === '52.50', `${s.name}: X event 2 h = 52.50`);

    // Copy
    await page.click('#copy');
    await page.waitForTimeout(150);
    check((await t('#copy-msg')).length > 0, `${s.name}: copy gives feedback`);

    // Clear
    await page.click('button[type="reset"]');
    await page.waitForTimeout(50);
    check(await page.isVisible('#empty'), `${s.name}: clear returns to empty state`);
    check((await page.inputValue('#zone')) === '', `${s.name}: zone cleared`);

    // Tap targets
    const small = await page.evaluate(() => [...document.querySelectorAll('button, select, input[type=text], input[type=time], .seg label, .check')]
      .filter((e) => e.offsetParent !== null).filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.id || e.textContent.trim()).slice(0, 5));
    check(small.length === 0, `${s.name}: tap targets >= 44 px ${small.join(', ')}`);
    check(errors.length === 0, `${s.name}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})();
