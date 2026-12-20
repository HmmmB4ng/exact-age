// Unit tests for site/uae-leave-salary-calculator/leave.js. Run: npm test
// Expected numbers are worked out by hand: 30 days a year (2.5 a month, 30 x days/365 for leftover days),
// 2 days a month between 6 and 12 months, 0 under 6 months; payout = unused days x basic / 30.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require(path.join(__dirname, '..', 'site', 'uae-leave-salary-calculator', 'leave.js'));

const calc = (start, last, basic, taken, today) => L.calculate({ start, last, basic, taken, today });
const f = L.formatFils, d = L.formatDays;

test('worked example from the page: 3 years 6 months, 75 taken, AED 6,000', () => {
  const r = calc('2023-01-01', '2026-06-30', '6,000', '75');
  assert.equal(r.ok, true);
  assert.deepEqual(r.service, { years: 3, months: 6, days: 0 });
  assert.equal(d(r.earned), '105');
  assert.equal(d(r.balance), '30');
  assert.equal(f(r.daily), '200.00');
  assert.equal(f(r.payout), '6,000.00');
  assert.deepEqual(r.notes, []);
});

test('first year: 8 months = 16 days at AED 4,500 = 2,400', () => {
  const r = calc('2026-01-01', '2026-08-31', '4500', '');
  assert.equal(r.band, 'first-year');
  assert.equal(d(r.earned), '16');
  assert.equal(f(r.payout), '2,400.00');
});

test('first year counts completed months only: 7 months 20 days = 14 days', () => {
  const r = calc('2026-01-01', '2026-08-20', '3000', '0');
  assert.deepEqual(r.service, { years: 0, months: 7, days: 20 });
  assert.equal(d(r.earned), '14');
  assert.equal(f(r.payout), '1,400.00'); // 14 x 100
});

test('under 6 months: no leave, payout 0', () => {
  const r = calc('2026-01-01', '2026-06-29', '5000', '');
  assert.deepEqual(r.service, { years: 0, months: 5, days: 29 });
  assert.equal(r.band, 'under6');
  assert.equal(r.earned, 0);
  assert.equal(r.payout, 0);
  assert.ok(r.notes.includes('under6'));
});

test('exactly 6 completed months = 12 days', () => {
  const r = calc('2026-01-01', '2026-06-30', '5000', '');
  assert.deepEqual(r.service, { years: 0, months: 6, days: 0 });
  assert.equal(d(r.earned), '12');
});

test('exactly 1 year = 30 days', () => {
  const r = calc('2025-03-01', '2026-02-28', '9,000', '');
  assert.deepEqual(r.service, { years: 1, months: 0, days: 0 });
  assert.equal(d(r.earned), '30');
  assert.equal(f(r.payout), '9,000.00');
});

test('leftover days after a year: 1 year 15 days = 30 + 30 x 15/365 = 31.23', () => {
  const r = calc('2025-01-01', '2026-01-15', '7300', '');
  assert.deepEqual(r.service, { years: 1, months: 0, days: 15 });
  assert.equal(d(r.earned), '31.23');   // 1.2329 rounds to 1.23
  assert.equal(f(r.payout), '7,599.30'); // 31.23 x 7300 / 30 = 7599.30
});

test('half days taken and fils rounding (halves up)', () => {
  // 2 years = 60 days, 47.5 taken -> 12.5 days x 4,999 / 30 = 2,082.916.. -> 2,082.92
  const r = calc('2024-05-01', '2026-04-30', '4,999', '47.5');
  assert.equal(d(r.balance), '12.5');
  assert.equal(f(r.payout), '2,082.92');
});

test('balance over a year of leave adds the carry-forward note', () => {
  const r = calc('2021-01-01', '2025-12-31', '6000', '100');
  assert.equal(d(r.earned), '150');
  assert.equal(d(r.balance), '50');
  assert.ok(r.notes.includes('carry'));
});

test('future last day adds the planning note', () => {
  const r = calc('2024-01-01', '2027-03-31', '6000', '0', { y: 2026, m: 12, d: 20 });
  assert.ok(r.notes.includes('future'));
});

test('matches the gratuity calculator service length (shared code)', () => {
  const G = require(path.join(__dirname, '..', 'site', 'uae-gratuity-calculator', 'gratuity.js'));
  const g = G.calculate({ start: { y: 2019, m: 2, d: 10 }, lastDay: { y: 2026, m: 11, d: 3 }, basic: 5000, unpaidDays: 0 });
  const r = calc('2019-02-10', '2026-11-03', '5000', '');
  assert.deepEqual(r.service, g.service);
});

test('errors: missing and impossible input', () => {
  let r = L.calculate({});
  assert.equal(r.ok, false);
  assert.match(r.errors.start, /started work/);
  assert.match(r.errors.last, /last working day/);
  assert.match(r.errors.basic, /basic salary/);
  r = calc('2026-02-30', '2026-03-01', '1000', '');
  assert.match(r.errors.start, /does not exist/);
  r = calc('2026-03-01', '2026-02-01', '1000', '');
  assert.match(r.errors.last, /on or after/);
  r = calc('2024-01-01', '2026-01-01', '-5', '');
  assert.ok(r.errors.basic);
  r = calc('2024-01-01', '2026-01-01', '5000', '-2');
  assert.match(r.errors.taken, /negative/);
  r = calc('2024-01-01', '2026-01-01', '5000', 'ten');
  assert.match(r.errors.taken, /numbers only/);
  r = calc('2024-01-01', '2025-12-31', '5000', '61');
  assert.match(r.errors.taken, /more than the 60 days/);
});

test('script tags load shared helpers before leave.js', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'uae-leave-salary-calculator', 'index.html'), 'utf8');
  const order = ['gratuity.js', 'overtime.js', 'leave.js', 'app.js'].map((s) => html.indexOf(s + '"></script>'));
  assert.ok(order.every((i) => i > 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
});
