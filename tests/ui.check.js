// Browser checks (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/ui.check.js)
// Opens the site at several screen sizes, fakes "today", clicks through the main flows,
// checks for layout overflow and console errors, and saves screenshots to tests/screenshots/.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'index.html');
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
    await page.clock.setFixedTime(new Date('2026-12-20T09:00:00+04:00'));
    await page.goto(SITE);

    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check(!(await overflow()), `${s.name}: no horizontal scroll on load`);
    check(await page.isVisible('#empty'), `${s.name}: empty state shown`);
    check((await page.getAttribute('#birth', 'max')) === '2026-12-20', `${s.name}: birth picker max = today (Dubai)`);
    await page.screenshot({ path: path.join(SHOTS, `${s.name}-1-empty.png`), fullPage: false });

    // Empty submit -> error
    await page.click('button[type=submit]');
    check((await page.textContent('#birth-error')).includes('Enter your date of birth'), `${s.name}: empty submit shows error`);
    check((await page.getAttribute('#birth', 'aria-invalid')) === 'true', `${s.name}: field marked invalid`);
    check(await page.evaluate(() => document.activeElement.id === 'birth'), `${s.name}: focus moved to the field`);

    // Future date -> error (bypass the picker max by setting value directly)
    await page.fill('#birth', '2027-01-05');
    await page.click('button[type=submit]');
    check((await page.textContent('#birth-error')).includes('future'), `${s.name}: future date rejected`);

    // Feb 29 birthday
    await page.fill('#birth', '2000-02-29');
    await page.click('button[type=submit]');
    check(await page.isVisible('#filled'), `${s.name}: result shown`);
    const ymd = [await page.textContent('#r-years'), await page.textContent('#r-months'), await page.textContent('#r-days')];
    check(ymd.join(',') === '26,9,21', `${s.name}: 2000-02-29 -> 26y 9m 21d (got ${ymd})`);
    check((await page.textContent('#bday-title')) === 'Next birthday in 70 days', `${s.name}: countdown 70 days to 2027-02-28 (got "${await page.textContent('#bday-title')}")`);
    check((await page.textContent('#s-weekday')) === 'Tuesday', `${s.name}: born on Tuesday`);
    check((await page.textContent('#s-hijri')).includes('AH'), `${s.name}: Hijri age shown`);
    check(!(await page.isVisible('#birth-error')), `${s.name}: error cleared after valid input`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `${s.name}-2-result.png`) });
    await page.screenshot({ path: path.join(SHOTS, `${s.name}-2-page.png`), fullPage: true });

    // Birthday today
    await page.fill('#birth', '1990-12-20');
    await page.click('button[type=submit]');
    check((await page.textContent('#bday-title')).startsWith('Happy birthday'), `${s.name}: birthday-today message`);
    check((await page.textContent('#r-years')) === '36' && (await page.textContent('#r-days')) === '0', `${s.name}: 36y 0m 0d on birthday`);
    check((await page.textContent('#u-days')) === 'days' && (await page.textContent('#u-months')) === 'months', `${s.name}: plural units`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `${s.name}-3-birthday.png`) });

    // Age on a different date, before birth -> error
    await page.click('.more summary');
    await page.fill('#asof', '1980-01-01');
    await page.click('button[type=submit]');
    check((await page.textContent('#asof-error')).includes('on or after'), `${s.name}: "age on" before birth rejected`);
    check(await page.isVisible('#empty'), `${s.name}: stale result hidden after error`);

    // Age on a different date, valid
    await page.fill('#asof', '2030-09-01');
    await page.click('button[type=submit]');
    check((await page.textContent('#result-label')) === 'Age on 1 September 2030', `${s.name}: custom date label`);
    check((await page.textContent('#r-years')) === '39', `${s.name}: age 39 on 2030-09-01`);

    // Singular units
    await page.fill('#birth', '2025-11-19');
    await page.fill('#asof', '');
    await page.click('button[type=submit]');
    const u = [await page.textContent('#u-years'), await page.textContent('#u-months'), await page.textContent('#u-days')];
    check(u.join(',') === 'year,month,day', `${s.name}: singular units 1y 1m 1d (got ${u})`);

    // Reset
    await page.click('button[type=reset]');
    check(await page.isVisible('#empty'), `${s.name}: reset returns to empty state`);

    // Keyboard only: type in field, press Enter
    await page.fill('#birth', '1985-07-04');
    await page.press('#birth', 'Enter');
    check(await page.isVisible('#filled'), `${s.name}: Enter key submits`);

    // Tap target sizes on mobile
    if (s.mobile) {
      const small = await page.evaluate(() => [...document.querySelectorAll('button, summary, input')]
        .filter((el) => el.offsetParent !== null)
        .filter((el) => { const r = el.getBoundingClientRect(); return r.height < 44; })
        .map((el) => el.tagName + '#' + el.id));
      check(small.length === 0, `${s.name}: all visible controls >= 44px tall ${small.join(' ')}`);
    }

    check(errors.length === 0, `${s.name}: no console errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // Privacy page loads
  const p = await browser.newPage();
  await p.goto(SITE.replace('index.html', 'privacy.html'));
  check((await p.textContent('h1')) === 'Privacy', 'privacy page loads');
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll UI checks passed');
  process.exit(failures ? 1 : 0);
})();
