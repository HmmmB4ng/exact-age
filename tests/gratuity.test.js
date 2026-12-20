// Unit tests for site/uae-gratuity-calculator/gratuity.js. Run: npm test
// Worked examples come from published sources (links in the comments), checked 2026-12-20.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const G = require(path.join(__dirname, '..', 'site', 'uae-gratuity-calculator', 'gratuity.js'));

const D = (s) => { const d = G.parseISODate(s); if (!d) throw new Error('bad test date ' + s); return d; };
const calc = (start, last, basic, unpaid) => G.calculate({ start: D(start), lastDay: D(last), basic, unpaidDays: unpaid || 0 });

test('service length counts the last working day', () => {
  assert.deepEqual(G.serviceBetween(D('2020-01-01'), D('2023-01-01')), { years: 3, months: 0, days: 0 });
  const r = calc('2020-01-01', '2022-12-31', 5000);
  assert.deepEqual(r.service, { years: 3, months: 0, days: 0 });
  assert.equal(r.countedDays, 1096);
});

test('month-end start dates clamp correctly', () => {
  // Started 31 Jan, last day 27 Feb (non-leap) -> end exclusive 28 Feb = one full month
  assert.deepEqual(G.serviceBetween(D('2023-01-31'), D('2023-02-28')), { years: 0, months: 1, days: 0 });
  assert.deepEqual(G.serviceBetween(D('2024-02-29'), D('2025-02-28')), { years: 1, months: 0, days: 0 });
});

// Khaleej Times gratuity calculator page: https://www.khaleejtimes.com/uae/jobs/gratuity-calculator
test('Khaleej Times: AED 8,000 for 4 years = AED 22,400', () => {
  const r = calc('2021-01-01', '2024-12-31', 8000);
  assert.equal(r.total, 22400);
  assert.equal(r.dailyWage, 266.67);
});
test('Khaleej Times: AED 12,000 for 8 years = AED 78,000 (42,000 + 36,000)', () => {
  const r = calc('2017-01-01', '2024-12-31', 12000);
  assert.equal(r.firstAmount, 42000);
  assert.equal(r.laterAmount, 36000);
  assert.equal(r.total, 78000);
});

// Gulf News: https://gulfnews.com/living-in-uae/ask-us/uae-gratuity-calculator-what-are-your-end-of-service-dues-1.1681396008992
test('Gulf News: AED 7,000 for 2 years = AED 9,800', () => {
  assert.equal(calc('2022-03-01', '2024-02-29', 7000).total, 9800);
});
test('Gulf News: AED 7,000 for 7 years = AED 38,500', () => {
  assert.equal(calc('2015-06-10', '2022-06-09', 7000).total, 38500);
});

// Zoho Payroll UAE: https://www.zoho.com/en-ae/payroll/academy/compliance/uae-gratuity-by-tenure.html
test('Zoho: AED 5,000 for 3 years 8 months = AED 12,833', () => {
  const r = calc('2019-03-15', '2022-11-14', 5000);
  assert.deepEqual(r.service, { years: 3, months: 8, days: 0 });
  assert.equal(Math.round(r.total), 12833);
});
test('Zoho: AED 5,000 for 6 years 4 months = AED 24,167', () => {
  assert.equal(Math.round(calc('2018-01-01', '2024-04-30', 5000).total), 24167);
});
test('Zoho: AED 15,000 for 6 years 3 months = AED 71,250', () => {
  assert.equal(calc('2018-01-01', '2024-03-31', 15000).total, 71250);
});
test('Zoho: AED 25,000 for 12 years = AED 262,500 (cap not reached)', () => {
  const r = calc('2012-01-01', '2023-12-31', 25000);
  assert.equal(r.total, 262500);
  assert.equal(r.capped, false);
});

test('two-year cap: 30 years on AED 10,000 is capped at AED 240,000', () => {
  const r = calc('1990-01-01', '2019-12-31', 10000);
  assert.equal(r.uncapped, 285000);
  assert.equal(r.capped, true);
  assert.equal(r.total, 240000);
});

test('under one year: not eligible, AED 0', () => {
  const r = calc('2024-01-01', '2024-12-30', 9000);
  assert.equal(r.eligible, false);
  assert.equal(r.total, 0);
});
test('exactly one year: eligible, 21 days', () => {
  const r = calc('2024-01-01', '2024-12-31', 9000);
  assert.equal(r.eligible, true);
  assert.equal(r.total, 6300);
});

test('unpaid absence days are removed from service', () => {
  // Exactly 1 year minus 10 unpaid days -> under a year -> not eligible
  const r = calc('2024-01-01', '2024-12-31', 9000, 10);
  assert.equal(r.eligible, false);
  // 3 years with 31 unpaid days in a 31-day month span -> 2 years 11 months
  const r2 = calc('2020-01-01', '2022-12-31', 6000, 31);
  assert.deepEqual(r2.service, { years: 2, months: 11, days: 0 });
  assert.equal(r2.total, round2(21 * 200 * (2 + 11 / 12)));
});
function round2(n) { return Math.round(n * 100) / 100; }

test('crossing the 5-year line mid-year splits the rates', () => {
  // 5 years 6 months on AED 6,000: 5*21*200 + 0.5*30*200 = 21,000 + 3,000
  const r = calc('2019-01-01', '2024-06-30', 6000);
  assert.equal(r.firstAmount, 21000);
  assert.equal(r.laterAmount, 3000);
  assert.equal(r.total, 24000);
});

test('leftover days count as a fraction of 365', () => {
  // 1 Jan 2023 to 13 Mar 2024 inclusive = 1 year 2 months 13 days on AED 3,000
  const r = calc('2023-01-01', '2024-03-13', 3000);
  assert.deepEqual(r.service, { years: 1, months: 2, days: 13 });
  assert.equal(r.total, round2(21 * 100 * (1 + 2 / 12 + 13 / 365)));
});

test('amount parsing', () => {
  assert.equal(G.parseAmount('8,000'), 8000);
  assert.equal(G.parseAmount(' 12 500.50 '), 12500.5);
  assert.equal(G.parseAmount('AED 9000'), 9000);
  assert.ok(isNaN(G.parseAmount('8k')));
  assert.ok(isNaN(G.parseAmount('-5')));
  assert.ok(isNaN(G.parseAmount('1.234')));
  assert.ok(isNaN(G.parseAmount('<script>')));
});

test('validation messages', () => {
  const ok = { start: '2020-01-01', lastDay: '2024-12-31', basic: '8000', unpaid: '' };
  assert.equal(G.validate(ok).ok, true);
  assert.equal(G.validate({ ...ok, start: '' }).field, 'start');
  assert.equal(G.validate({ ...ok, start: '2023-02-30' }).field, 'start');
  assert.equal(G.validate({ ...ok, start: '1949-12-31' }).field, 'start');
  assert.equal(G.validate({ ...ok, lastDay: '' }).field, 'last');
  assert.equal(G.validate({ ...ok, lastDay: '2019-12-31' }).field, 'last');
  assert.equal(G.validate({ ...ok, basic: '' }).field, 'basic');
  assert.equal(G.validate({ ...ok, basic: '0' }).field, 'basic');
  assert.equal(G.validate({ ...ok, basic: 'abc' }).field, 'basic');
  assert.equal(G.validate({ ...ok, basic: '99999999' }).field, 'basic');
  assert.equal(G.validate({ ...ok, unpaid: '2.5' }).field, 'unpaid');
  assert.equal(G.validate({ ...ok, unpaid: '99999' }).field, 'unpaid');
  assert.equal(G.validate({ ...ok, unpaid: '1828' }).field, 'unpaid');
  assert.equal(G.validate({ ...ok, unpaid: '1827' }).ok, true);
  assert.equal(G.validate({ ...ok, basic: '8,000.50' }).input.basic, 8000.5);
});
