// Unit tests for site/age.js. Run: node --test tests/
// Uses only Node's built-in test runner (Node 18+). No installs needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const A = require(path.join(__dirname, '..', 'site', 'age.js'));

const D = (s) => { const d = A.parseISODate(s); if (!d) throw new Error('bad test date ' + s); return d; };
const age = (b, t) => { const r = A.ageBetween(D(b), D(t)); return [r.years, r.months, r.days]; };

test('leap years', () => {
  assert.equal(A.isLeapYear(2024), true);
  assert.equal(A.isLeapYear(2023), false);
  assert.equal(A.isLeapYear(1900), false);
  assert.equal(A.isLeapYear(2000), true);
  assert.equal(A.daysInMonth(2024, 2), 29);
  assert.equal(A.daysInMonth(2100, 2), 28);
});

test('strict date parsing rejects impossible dates', () => {
  assert.equal(A.parseISODate('2023-02-29'), null);
  assert.equal(A.parseISODate('2023-04-31'), null);
  assert.equal(A.parseISODate('2023-13-01'), null);
  assert.equal(A.parseISODate('2023-00-10'), null);
  assert.equal(A.parseISODate('2023-1-1'), null);
  assert.equal(A.parseISODate(''), null);
  assert.equal(A.parseISODate('abc'), null);
  assert.equal(A.parseISODate(undefined), null);
  assert.deepEqual(A.parseISODate('2024-02-29'), { y: 2024, m: 2, d: 29 });
});

test('basic exact age', () => {
  assert.deepEqual(age('2000-03-15', '2025-12-20'), [25, 9, 5]);
  assert.deepEqual(age('1990-06-10', '2026-12-20'), [36, 6, 10]);
  assert.deepEqual(age('2026-12-20', '2026-12-20'), [0, 0, 0]);
  assert.deepEqual(age('2026-11-20', '2026-12-19'), [0, 0, 29]);
});

test('month-end birthdays clamp to last day of short months', () => {
  assert.deepEqual(age('2023-01-31', '2023-02-28'), [0, 1, 0]);
  assert.deepEqual(age('2023-01-31', '2023-03-01'), [0, 1, 1]);
  assert.deepEqual(age('2023-01-31', '2023-03-30'), [0, 1, 30]);
  assert.deepEqual(age('2023-01-31', '2023-03-31'), [0, 2, 0]);
  assert.deepEqual(age('2024-01-31', '2024-02-29'), [0, 1, 0]);
  assert.deepEqual(age('2023-05-31', '2023-06-30'), [0, 1, 0]);
  assert.deepEqual(age('2023-03-30', '2023-04-29'), [0, 0, 30]);
});

test('Feb 29 birthdays', () => {
  assert.deepEqual(age('2000-02-29', '2001-02-27'), [0, 11, 29]);
  assert.deepEqual(age('2000-02-29', '2001-02-28'), [1, 0, 0]);
  assert.deepEqual(age('2000-02-29', '2001-03-01'), [1, 0, 1]);
  assert.deepEqual(age('2000-02-29', '2004-02-28'), [3, 11, 30]);
  assert.deepEqual(age('2000-02-29', '2004-02-29'), [4, 0, 0]);
  const n = A.nextBirthday(D('2000-02-29'), D('2025-03-01'));
  assert.equal(A.toISO(n.date), '2026-02-28');
  assert.equal(n.daysUntil, 364);
  const n2 = A.nextBirthday(D('2000-02-29'), D('2027-03-01'));
  assert.equal(A.toISO(n2.date), '2028-02-29');
  assert.equal(A.nextBirthday(D('2000-02-29'), D('2026-02-28')).isToday, true);
});

test('next birthday countdown', () => {
  const today = A.nextBirthday(D('1990-12-20'), D('2026-12-20'));
  assert.equal(today.isToday, true);
  assert.equal(today.daysUntil, 0);
  assert.equal(today.turning, 36);

  const tomorrow = A.nextBirthday(D('1990-12-21'), D('2026-12-20'));
  assert.equal(tomorrow.daysUntil, 1);
  assert.equal(tomorrow.turning, 36);

  const yesterday = A.nextBirthday(D('1990-12-19'), D('2026-12-20'));
  assert.equal(A.toISO(yesterday.date), '2027-12-19');
  assert.equal(yesterday.daysUntil, 364);
  assert.equal(yesterday.turning, 37);

  const newYear = A.nextBirthday(D('1990-12-31'), D('2027-01-01'));
  assert.equal(newYear.daysUntil, 364);

  const crossLeap = A.nextBirthday(D('1990-03-01'), D('2028-03-02'));
  assert.equal(crossLeap.daysUntil, 364); // 2029-03-01, no Feb 29 in between

  const born = A.nextBirthday(D('2026-12-20'), D('2026-12-20'));
  assert.equal(born.isToday, false);
  assert.equal(born.turning, 1);
  assert.equal(born.daysUntil, 365);
});

test('totals', () => {
  const r = A.ageBetween(D('2000-01-01'), D('2001-01-01'));
  assert.equal(r.totalDays, 366);
  assert.equal(r.totalWeeks, 52);
  assert.equal(r.totalMonths, 12);
  assert.equal(A.ageBetween(D('1900-01-01'), D('2000-01-01')).totalDays, 36524);
});

test('weekday', () => {
  assert.equal(A.weekday(D('2000-01-01')), 'Saturday');
  assert.equal(A.weekday(D('2026-12-20')), 'Sunday');
  assert.equal(A.weekday(D('1900-01-01')), 'Monday');
});

test('property: years/months/days always reconstruct the target date (5,000 random pairs)', () => {
  let seed = 42;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = 0; i < 5000; i++) {
    const b = { y: 1900 + rnd(127), m: 1 + rnd(12), d: 1 };
    b.d = 1 + rnd(A.daysInMonth(b.y, b.m));
    const t = { y: b.y + rnd(100), m: 1 + rnd(12), d: 1 };
    t.d = 1 + rnd(A.daysInMonth(t.y, t.m));
    if (A.compare(t, b) < 0) continue;
    const r = A.ageBetween(b, t);
    const anchor = A.addMonths(b, r.totalMonths);
    assert.ok(A.compare(anchor, t) <= 0, 'anchor after target');
    assert.ok(A.compare(A.addMonths(b, r.totalMonths + 1), t) > 0, 'a whole month was missed');
    assert.equal(A.compare(t, anchor), r.days);
    assert.ok(r.months >= 0 && r.months <= 11 && r.days >= 0 && r.days <= 30);
    const n = A.nextBirthday(b, t);
    assert.ok(n.daysUntil >= 0 && n.daysUntil <= 366);
  }
});

test('validation messages', () => {
  const today = D('2026-12-20');
  assert.equal(A.validate('', '', today).field, 'birth');
  assert.match(A.validate('', '', today).message, /Enter your date of birth/);
  assert.match(A.validate('2023-02-30', '', today).message, /does not exist/);
  assert.match(A.validate('2026-12-21', '', today).message, /future/);
  assert.match(A.validate('2026-12-21', '2030-01-01', today).message, /future/);
  assert.match(A.validate('1899-12-31', '', today).message, /1900/);
  const r = A.validate('2000-01-01', '1999-12-31', today);
  assert.equal(r.field, 'asof');
  assert.match(r.message, /on or after/);
  assert.equal(A.validate('2000-01-01', '2023-02-29', today).field, 'asof');
  assert.equal(A.validate('2026-12-20', '', today).ok, true);   // born today is valid
  assert.equal(A.validate('2000-01-01', '2040-01-01', today).ok, true); // future "age on" is allowed
});

test('Hijri (Umm al-Qura) conversion and age', () => {
  assert.deepEqual(A.hijriParts(D('2000-01-01')), { y: 1420, m: 9, d: 24 });
  const h = A.hijriAge(D('1990-01-01'), D('2026-12-20'));
  assert.ok(h);
  const g = A.ageBetween(D('1990-01-01'), D('2026-12-20')).years;
  assert.equal(g, 36);
  assert.equal(h.years, 38); // ~36.97 * 365.2425 / 354.367 = 38.1
  assert.match(h.birthLabel, /AH$/);
  assert.equal(A.hijriAge(D('2026-12-20'), D('2026-12-20')).years, 0);
});

test('todayLocal uses the device calendar date and day counts ignore DST', () => {
  // 2026-12-20 20:30 UTC is already 21 Dec in Dubai (UTC+4) but still 20 Dec in Los Angeles.
  const instant = new Date(Date.UTC(2026, 11, 20, 20, 30));
  const local = A.todayLocal(instant);
  const expected = instant.toLocaleDateString('en-CA'); // YYYY-MM-DD in the process time zone
  assert.equal(A.toISO(local), expected);
  if (process.env.TZ === 'Asia/Dubai') assert.equal(expected, '2026-12-21');
  if (process.env.TZ === 'America/Los_Angeles') assert.equal(expected, '2026-12-20');
  // Across US/EU daylight-saving switches, day counts must stay whole.
  assert.equal(A.compare(D('2026-03-09'), D('2026-03-07')), 2);
  assert.equal(A.compare(D('2026-11-02'), D('2026-10-31')), 2);
  assert.equal(A.compare(D('2026-03-30'), D('2026-03-28')), 2);
});
