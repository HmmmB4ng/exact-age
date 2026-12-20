// Browser checks for the working days page (optional, for developers). Needs Playwright + Chrome:
//   npm i -D playwright   (then: node tests/workdays.ui.check.js)
// Opens the page at several screen sizes, fills the form, checks results, errors, layout and console.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const SITE = 'file://' + path.join(__dirname, '..', 'site', 'uae-working-days-calculator', 'index.html');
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
    const submit = () => page.click('#go');

    check(!(await overflow()), `${s.name}: no horizontal scroll on load`);
    check(await page.isVisible('#empty'), `${s.name}: empty state shown`);
    check((await page.inputValue('#start')).length === 10, `${s.name}: start date prefilled with today`);
    check((await t('#week-summary')) === 'Saturday and Sunday', `${s.name}: default weekend Sat-Sun`);
    await page.screenshot({ path: path.join(SHOTS, `w-${s.name}-1-empty.png`) });

    // Missing end date
    await submit();
    check((await t('#end-error')).includes('Enter an end date'), `${s.name}: empty end date rejected`);
    check(await page.evaluate(() => document.activeElement.id === 'end'), `${s.name}: focus moved to end date`);

    // End before start
    await page.fill('#start', '2026-12-31');
    await page.fill('#end', '2026-12-01');
    await submit();
    check((await t('#end-error')).includes('on or after'), `${s.name}: end before start rejected`);

    // December 2026 = 21 working days (private)
    await page.fill('#start', '2026-12-01');
    await page.fill('#end', '2026-12-31');
    await submit();
    check(await page.isVisible('#filled'), `${s.name}: result shown`);
    check((await t('#r-big')) === '21', `${s.name}: Dec 2026 = 21 working days (got ${await t('#r-big')})`);
    check((await t('#r-hol')) === '2', `${s.name}: 2 holidays skipped`);
    check((await page.locator('#r-rows tr').count()) === 2, `${s.name}: 2 holiday rows listed`);
    check(!(await page.isVisible('#end-error')), `${s.name}: error cleared after valid input`);
    check(await page.isHidden('#r-warn'), `${s.name}: no warning for confirmed dates`);
    check(!(await overflow()), `${s.name}: no horizontal scroll with result`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `w-${s.name}-2-result.png`) });
    await page.screenshot({ path: path.join(SHOTS, `w-${s.name}-2-page.png`), fullPage: true });

    // Federal government list
    await page.selectOption('#holidays', 'federal');
    await submit();
    check((await t('#r-big')) === '20', `${s.name}: federal Dec 2026 = 20`);
    await page.selectOption('#holidays', 'private');

    // Friday half day and weekend summary
    await page.click('#week summary');
    await page.check('#fri-half');
    check((await t('#week-summary')).includes('Friday half day'), `${s.name}: half-day summary`);
    await page.fill('#start', '2026-06-01');
    await page.fill('#end', '2026-06-07');
    await submit();
    check((await t('#r-big')) === '4.5', `${s.name}: week with Friday half day = 4.5`);
    // Ticking Friday off disables half day
    await page.check('#off-fri');
    check(await page.isDisabled('#fri-half'), `${s.name}: half day disabled when Friday is off`);
    // Six-day week: untick Fri and Sat
    await page.uncheck('#off-fri');
    await page.uncheck('input[name=off][value="6"]');
    await submit();
    check((await t('#r-big')) === '6', `${s.name}: Mon-Sat week = 6`);
    // All days off
    for (const v of ['1', '2', '3', '4', '5', '6']) await page.check(`input[name=off][value="${v}"]`);
    await submit();
    check((await t('#days-error')).includes('at least one'), `${s.name}: all-days-off rejected`);
    check(await page.isVisible('#empty'), `${s.name}: no stale result after error`);

    // Reset restores defaults
    await page.click('button[type=reset]');
    await page.waitForTimeout(50);
    check((await t('#week-summary')) === 'Saturday and Sunday', `${s.name}: reset restores weekend`);
    check(await page.isVisible('#empty'), `${s.name}: reset returns to empty state`);

    // Add mode across expected Eid 2027
    await page.click('text=Add days');
    check(await page.isVisible('#count') && await page.isHidden('#end'), `${s.name}: add mode swaps fields`);
    check((await t('#go')) === 'Find the date', `${s.name}: button text changes`);
    await page.fill('#start', '2027-03-08');
    await page.fill('#count', 'ten');
    await submit();
    check((await t('#count-error')).includes('whole number'), `${s.name}: non-number rejected`);
    await page.fill('#count', '1');
    await submit();
    check((await t('#r-big')) === 'Fri 12 Mar 2027', `${s.name}: 1 working day after 8 Mar 2027 = Fri 12 Mar (got ${await t('#r-big')})`);
    check(await page.isVisible('#r-warn') && (await t('#r-warn')).includes('expected'), `${s.name}: expected-date warning`);
    check((await page.locator('#r-rows .tag.exp').count()) === 3, `${s.name}: expected tags on rows`);
    await page.locator('#result').screenshot({ path: path.join(SHOTS, `w-${s.name}-3-add.png`) });

    // Enter key submits; outside data range warning
    await page.fill('#start', '2028-01-03');
    await page.fill('#count', '10');
    await page.press('#count', 'Enter');
    check((await t('#r-big')) === 'Mon 17 Jan 2028', `${s.name}: Enter submits, 10 after 3 Jan 2028 = Mon 17 Jan 2028 (got ${await t('#r-big')})`);
    check((await t('#r-warn')).includes('2026 and 2027'), `${s.name}: outside-range warning`);

    if (s.mobile) {
      const small = await page.evaluate(() => [...document.querySelectorAll('button, summary, select, input:not([type=checkbox]):not([type=radio]), .seg label, .days label')]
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
  await p.goto(SITE.replace('uae-working-days-calculator/index.html', 'index.html'));
  check(await p.isVisible('a[href="uae-working-days-calculator/"]'), 'age page links to working days calculator');
  await p.goto(SITE.replace('uae-working-days-calculator/index.html', 'uae-gratuity-calculator/index.html'));
  check(await p.isVisible('a[href="../uae-working-days-calculator/"]'), 'gratuity page links to working days calculator');
  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll working days UI checks passed');
  process.exit(failures ? 1 : 0);
})();
