// Unit tests for site/uae-overtime-calculator/overtime.js. Run: npm test
// Expected numbers are worked out by hand: hourly = basic / 30 / 8, daily = basic / 30,
// overtime x 125%, 10 pm-4 am x 150% (125% for shift workers), rest day / public holiday = daily x 150%.
// Each line rounded to the nearest fils, halves up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const O = require(path.join(__dirname, '..', 'site', 'uae-overtime-calculator', 'overtime.js'));

const calc = (basic, o = {}) => O.calculate(Object.assign({ basic }, o));
const f = (fils) => O.formatFils(fils);

test('worked example from the page: basic AED 4,800', () => {
  const r = calc('4,800', { dayHours: '10', nightHours: '4', restDays: '1', holidayDays: '2' });
  assert.equal(r.ok, true);
  assert.equal(f(r.hourly), '20.00');
  assert.equal(f(r.daily), '160.00');
  assert.equal(f(r.lines.day.fils), '250.00');     // 10 x 20 x 1.25
  assert.equal(f(r.lines.night.fils), '120.00');   // 4 x 20 x 1.5
  assert.equal(f(r.lines.rest.fils), '240.00');    // 1 x 160 x 1.5
  assert.equal(f(r.lines.holiday.fils), '480.00'); // 2 x 160 x 1.5
  assert.equal(f(r.total), '1,090.00');
  assert.deepEqual(r.warnings, []);
});

test('shift workers get 25% for night overtime, not 50%', () => {
  const r = calc('4800', { nightHours: '4', shift: true });
  assert.equal(r.lines.night.rate, 125);
  assert.equal(f(r.total), '100.00'); // 4 x 20 x 1.25
  assert.equal(f(calc('4800', { nightHours: '4', shift: false }).total), '120.00');
});

test('more worked examples', () => {
  // AED 5,000: hourly 20.8333..., 2 h x 1.25 = 52.0833 -> 52.08
  assert.equal(f(calc('5000', { dayHours: '2' }).total), '52.08');
  // Rest day on AED 5,000: 166.666... x 1.5 = 250.00 exactly (not 166.67 x 1.5 = 250.01)
  assert.equal(f(calc('5000', { restDays: '1' }).total), '250.00');
  assert.equal(f(calc('5000', { restDays: '1' }).daily), '166.67');
  // AED 7,500: hourly 31.25, 2 night hours x 1.5 = 93.75
  assert.equal(f(calc('7500', { nightHours: '2' }).total), '93.75');
  // AED 9,000: daily 300, 1 holiday x 1.5 = 450
  assert.equal(f(calc('9000', { holidayDays: '1' }).total), '450.00');
  // AED 3,000: hourly 12.50, 7.5 h x 1.25 = 117.1875 -> 117.19
  assert.equal(f(calc('3000', { dayHours: '7.5' }).total), '117.19');
  assert.equal(f(calc('3000', { dayHours: '7:30' }).total), '117.19');
  // AED 1,500 (low wage): hourly 6.25, 20 h x 1.25 = 156.25
  assert.equal(f(calc('1500', { dayHours: '20' }).total), '156.25');
});

test('rounding: halves up, per line', () => {
  // 0.96 AED basic, 1 h: 96 fils x 1.25 / 240 = 0.5 fils exactly -> 1 fils
  assert.equal(calc('0.96', { dayHours: '1' }).total, 1);
  // 0.95 AED: 0.4948 fils -> 0
  assert.equal(calc('0.95', { dayHours: '1' }).total, 0);
});

test('matches exact fraction maths (BigInt) for 20,000 random inputs', () => {
  let seed = 4242;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const halfUp = (num, den) => (2n * num + den) / (2n * den);
  for (let i = 0; i < 20000; i++) {
    const basic = 1 + Math.floor(rnd() * 100000000);
    const h = Math.floor(rnd() * 74401);
    const d = Math.floor(rnd() * 32);
    assert.equal(BigInt(O.hoursPay(basic, h, 125)), halfUp(BigInt(basic) * BigInt(h) * 125n, 2400000n), `h ${basic} ${h}`);
    assert.equal(BigInt(O.hoursPay(basic, h, 150)), halfUp(BigInt(basic) * BigInt(h) * 150n, 2400000n), `n ${basic} ${h}`);
    assert.equal(BigInt(O.daysPay(basic, d, 150)), halfUp(BigInt(basic) * BigInt(d) * 150n, 3000n), `d ${basic} ${d}`);
  }
  // Largest inputs stay exact: AED 1,000,000 basic, 744 night hours = 1,000,000 / 240 x 1.5 x 744 = 4,650,000
  assert.equal(f(calc('1,000,000', { nightHours: '744' }).total), '4,650,000.00');
});

test('warning above 62 overtime hours (2 a day for 31 days)', () => {
  assert.deepEqual(calc('4800', { dayHours: '62' }).warnings, []);
  assert.deepEqual(calc('4800', { dayHours: '50', nightHours: '12.01' }).warnings, ['limit']);
  assert.deepEqual(calc('4800', { restDays: '31' }).warnings, []); // days do not count as overtime hours
});

test('reading what people type', () => {
  const s = (t, fils) => assert.equal(O.parseSalary(t).fils, fils, t);
  s('4800', 480000); s('4,800', 480000); s('AED 4,800.50', 480050); s('4800 aed', 480000); s('1 000', 100000); s('.5', 50);
  const h = (t, v) => assert.equal(O.parseHours(t).value, v, t);
  h('', 0); h('  ', 0); h('10', 1000); h('7.5', 750); h('7.25', 725); h('.5', 50); h('7:30', 750); h('7:15', 725); h('0:45', 75); h('10h', 1000); h('3 hours', 300); h('744', 74400);
  const d = (t, v) => assert.equal(O.parseDays(t).value, v, t);
  d('', 0); d('2', 2); d('1 day', 1); d('31', 31);
  const bad = (fn, t, word) => { const r = fn(t); assert.equal(r.ok, false, t); assert.match(r.message, word, t); };
  bad(O.parseSalary, '', /monthly basic salary/); bad(O.parseSalary, '0', /above zero/); bad(O.parseSalary, '-100', /above zero/);
  bad(O.parseSalary, '4,80', /dot for decimals/); bad(O.parseSalary, '4800.555', /2 decimal/); bad(O.parseSalary, 'abc', /numbers only/);
  bad(O.parseSalary, '1,000,000.01', /1,000,000 or less/); bad(O.parseSalary, '99999999', /1,000,000 or less/); bad(O.parseSalary, '1e5', /numbers only/);
  bad(O.parseHours, '-2', /negative/); bad(O.parseHours, 'two', /numbers only/); bad(O.parseHours, '1.125', /2 decimal/);
  bad(O.parseHours, '745', /744/); bad(O.parseHours, '7:10', /steps of 3/); bad(O.parseHours, '7:75', /numbers only/);
  bad(O.parseDays, '1.5', /whole days/); bad(O.parseDays, '-1', /negative/); bad(O.parseDays, '32', /31 days/);
});

test('calculate() errors: per field, and nothing to calculate', () => {
  const r = calc('', { dayHours: 'x', restDays: '40' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ['basic', 'dayHours', 'restDays']);
  const none = calc('4800', {});
  assert.equal(none.ok, false);
  assert.match(none.errors.dayHours, /overtime hours/);
});

test('formatting', () => {
  assert.equal(O.formatFils(0), '0.00');
  assert.equal(O.formatFils(123456789), '1,234,567.89');
  assert.equal(O.formatHours(1000), '10');
  assert.equal(O.formatHours(750), '7.5');
  assert.equal(O.formatHours(725), '7.25');
  assert.equal(O.formatHours(5), '0.05');
});

test('page states the same rates and examples as the code', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'uae-overtime-calculator', 'index.html'), 'utf8');
  assert.equal(O.RATE_DAY, 125); assert.equal(O.RATE_NIGHT, 150); assert.equal(O.RATE_REST, 150); assert.equal(O.RATE_HOLIDAY, 150);
  assert.equal(O.DAYS_DIVISOR, 30); assert.equal(O.HOURS_PER_DAY, 8);
  assert.match(html, /10 &times; 25 = <strong>AED 250<\/strong>/);
  assert.match(html, /4 &times; 30 = <strong>AED 120<\/strong>/);
  assert.match(html, /1 day at AED 160 = <strong>AED 240<\/strong>/);
  assert.match(html, /Rules checked on 20 December 2026/);
  assert.match(html, /Article 19\(2\)/);
  assert.match(html, /Article 28\(2\)/);
});
