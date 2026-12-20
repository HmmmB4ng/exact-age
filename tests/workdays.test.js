// Unit tests for site/uae-working-days-calculator/workdays.js. Run: npm test
// Expected numbers below were worked out by hand from a calendar and the holiday list on the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const W = require(path.join(__dirname, '..', 'site', 'uae-working-days-calculator', 'workdays.js'));

const D = (s) => { const d = W.parseISODate(s); if (!d) throw new Error('bad test date ' + s); return d; };
const SAT_SUN = [true, false, false, false, false, false, true];
const SUN_ONLY = [true, false, false, false, false, false, false];
const opts = (o) => Object.assign({ weekend: SAT_SUN, fridayHalf: false, holidays: 'private' }, o || {});
const count = (a, b, o) => W.countBetween(D(a), D(b), opts(o));
const add = (a, n, o) => W.addWorkingDays(D(a), n, opts(o));

test('one plain week, both dates included', () => {
  const r = count('2026-06-01', '2026-06-05'); // Mon to Fri
  assert.equal(r.workingDays, 5);
  assert.equal(r.calendarDays, 5);
  assert.equal(count('2026-06-01', '2026-06-01').workingDays, 1);
  assert.equal(count('2026-06-06', '2026-06-07').workingDays, 0); // Sat-Sun
});

test('December 2026: 23 weekdays minus National Day (2-3 Dec)', () => {
  const r = count('2026-12-01', '2026-12-31');
  assert.equal(r.workingDays, 21);
  assert.equal(r.holidayDays, 2);
  assert.equal(r.weekendDays, 8);
  // Federal government also had Fri 4 Dec off
  assert.equal(count('2026-12-01', '2026-12-31', { holidays: 'federal' }).workingDays, 20);
  // Without holidays
  assert.equal(count('2026-12-01', '2026-12-31', { holidays: 'none' }).workingDays, 23);
});

test('whole of 2026: 261 weekdays, 11 private-sector holiday weekdays', () => {
  const r = count('2026-01-01', '2026-12-31');
  assert.equal(r.calendarDays, 365);
  assert.equal(r.workingDays, 250);
  assert.equal(r.holidayDays, 11);
  // Eid Al Fitr 21-22 Mar fell on the weekend: listed, not subtracted twice
  const weekendEid = r.holidays.filter((h) => h.onWeekend).map((h) => h.iso);
  assert.deepEqual(weekendEid, ['2026-03-21', '2026-03-22']);
  assert.equal(r.expectedUsed, false);
  assert.equal(count('2026-01-01', '2026-12-31', { holidays: 'federal' }).workingDays, 248);
});

test('Eid Al Adha 2026 week (private: Tue 26 to Fri 29 May)', () => {
  assert.equal(count('2026-05-25', '2026-05-29').workingDays, 1);
  assert.equal(count('2026-05-25', '2026-05-29', { holidays: 'federal' }).workingDays, 0);
});

test('holiday on a weekend does not reduce working days (Hijri New Year 2027 is a Sunday)', () => {
  const r = count('2027-06-01', '2027-06-30');
  assert.equal(r.workingDays, 22);
  assert.equal(r.holidays.length, 1);
  assert.equal(r.holidays[0].onWeekend, true);
  assert.equal(r.expectedUsed, false);
});

test('add working days: start date not counted', () => {
  assert.equal(W.toISO(add('2027-01-04', 10).end), '2027-01-18');
  assert.equal(W.toISO(add('2026-06-05', 1).end), '2026-06-08'); // Fri + 1 = Mon
  assert.equal(W.toISO(add('2026-06-06', 1).end), '2026-06-08'); // Sat + 1 = Mon
});

test('add working days across expected Eid Al Fitr 2027 (Tue 9 to Thu 11 Mar)', () => {
  const r = add('2027-03-08', 1);
  assert.equal(W.toISO(r.end), '2027-03-12');
  assert.equal(r.expectedUsed, true);
  assert.equal(r.holidayDays, 3);
});

test('add over New Year 2027 (Fri 1 Jan) skips the holiday', () => {
  assert.equal(W.toISO(add('2026-12-31', 1).end), '2027-01-04');
});

test('Friday half day and six-day week', () => {
  assert.equal(count('2026-06-01', '2026-06-07', { fridayHalf: true }).workingDays, 4.5);
  assert.equal(count('2026-06-01', '2026-06-07', { fridayHalf: true }).halfDays, 1);
  assert.equal(count('2026-06-01', '2026-06-07', { weekend: SUN_ONLY }).workingDays, 6);
  // A holiday on a Friday beats the half day: 28 Aug 2026
  assert.equal(count('2026-08-24', '2026-08-28', { fridayHalf: true }).workingDays, 4);
  // 4.5 days a week: 9 working days after Sunday 31 May 2026 ends Friday 12 June
  assert.equal(W.toISO(add('2026-05-31', 9, { fridayHalf: true }).end), '2026-06-12');
});

test('dates outside 2026-2027 are flagged', () => {
  assert.equal(count('2025-12-29', '2026-01-02').outsideData, true);
  assert.equal(count('2025-12-29', '2026-01-02').workingDays, 4); // 1 Jan 2026 still skipped
  assert.equal(count('2027-12-27', '2028-01-07').outsideData, true);
  assert.equal(count('2026-01-01', '2027-12-31').outsideData, false);
  assert.equal(count('2025-01-01', '2025-01-31', { holidays: 'none' }).outsideData, false);
});

test('leap year February', () => {
  assert.equal(count('2028-02-01', '2028-02-29', { holidays: 'none' }).calendarDays, 29);
  assert.equal(count('2028-02-01', '2028-02-29', { holidays: 'none' }).workingDays, 21);
});

test('validation', () => {
  const base = { mode: 'count', start: '2026-06-01', end: '2026-06-05', weekend: SAT_SUN, holidays: 'private' };
  const v = (o) => W.validate(Object.assign({}, base, o));
  assert.equal(v({}).ok, true);
  assert.equal(v({ start: '' }).field, 'start');
  assert.equal(v({ start: '2026-02-30' }).field, 'start');
  assert.equal(v({ end: '' }).field, 'end');
  assert.match(v({ end: '2026-05-31' }).message, /on or after/);
  assert.match(v({ end: '2040-01-01' }).message, /10 years/);
  assert.equal(v({ weekend: [true, true, true, true, true, true, true] }).field, 'days');
  assert.equal(v({ holidays: 'evil' }).settings.holidays, 'private');
  // Friday half day is ignored when Friday is already a day off
  assert.equal(v({ fridayHalf: true, weekend: [false, false, false, false, false, true, true] }).settings.fridayHalf, false);
  const a = (o) => W.validate(Object.assign({}, base, { mode: 'add' }, o));
  assert.equal(a({ count: '' }).field, 'count');
  assert.equal(a({ count: '-3' }).field, 'count');
  assert.equal(a({ count: '1e3' }).field, 'count');
  assert.equal(a({ count: '0' }).field, 'count');
  assert.equal(a({ count: '99999' }).field, 'count');
  assert.equal(a({ count: '2.5' }).count, 2.5);
  assert.equal(a({ count: ' 30 ' }).count, 30);
});

test('holiday table on the page matches the data', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'uae-working-days-calculator', 'index.html'), 'utf8');
  const onPage = [...html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]);
  // First day of each run of consecutive private-sector holidays
  const days = W.holidaysBetween(D(W.DATA_FROM), D(W.DATA_TO), opts({ weekend: [false, false, false, false, false, false, false] })).map((h) => h.iso);
  const starts = days.filter((iso, i) => i === 0 || W.dayDiff(D(days[i - 1]), D(iso)) !== 1);
  assert.deepEqual(onPage, starts);
});
